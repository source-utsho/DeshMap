// Which positions a post's photo may come with (network step 3, C11). The points are made up:
// inside the country's box, or plainly outside it.

import { describe, expect, it, vi } from 'vitest';

// The check touches no database: the modules of ../auth/position that do are stood in for.
vi.mock('../db', () => ({ sql: undefined }));
vi.mock('../auth/area', () => ({}));
vi.mock('../contrib/places', () => ({}));

import { MAX_SKEW_MS } from '../auth/position';
import { COUNTRY } from '../map/nearme';
import { checkPhotoPosition, MAX_PHOTO_AGE_MS } from './photo-position';

const NOW = Date.UTC(2026, 11, 25, 6, 0, 0);
const limits = { maxAccuracyM: 5_000, maxAgeSec: 60, now: NOW };
const good = { lat: 23.5, lng: 90.25, accuracy: 25, at: NOW - 8_000, takenAt: NOW - 5_000 };
const reason = (change: Record<string, unknown>, with_ = limits) => {
  const r = checkPhotoPosition({ ...good, ...change }, with_);
  return r.ok ? 'ok' : r.reason;
};

describe('checkPhotoPosition', () => {
  it('answers the checked values', () => {
    expect(checkPhotoPosition(good, limits)).toEqual({ ok: true, value: good });
  });

  it('takes the exact shape and nothing else', () => {
    for (const bad of [null, undefined, 'x', [], {}]) expect(checkPhotoPosition(bad, limits)).toEqual({ ok: false, reason: 'invalid' });
    for (const key of Object.keys(good)) expect(reason({ [key]: undefined }), key).toBe('invalid');
    for (const key of Object.keys(good)) expect(reason({ [key]: '1' }), key).toBe('invalid');
    for (const key of Object.keys(good)) expect(reason({ [key]: NaN }), key).toBe('invalid');
    expect(reason({ use: 'area' })).toBe('invalid');
    expect(reason({ accuracy: -1 })).toBe('invalid');
    expect(reason({ at: NOW - 0.5 })).toBe('invalid');
    expect(reason({ takenAt: NOW - 0.5 })).toBe('invalid');
  });

  it('is inside the country, edges included', () => {
    const [w, s, e, n] = COUNTRY;
    for (const [lng, lat] of [[w, s], [e, n]]) expect(reason({ lng, lat })).toBe('ok');
    for (const out of [{ lng: w - 0.0001 }, { lng: e + 0.0001 }, { lat: s - 0.0001 }, { lat: n + 0.0001 }]) expect(reason(out)).toBe('outside');
  });

  it('is no rougher than the limit the caller gives', () => {
    expect(reason({ accuracy: 5_000 })).toBe('ok');
    expect(reason({ accuracy: 5_000.1 })).toBe('too_coarse');
    expect(reason({ accuracy: 51 }, { ...limits, maxAccuracyM: 50 })).toBe('too_coarse');
  });

  it('belongs to the moment of the photo, before or after, within the limit the caller gives', () => {
    const takenAt = NOW - 3_600_000;
    expect(reason({ takenAt, at: takenAt - 60_000 })).toBe('ok');
    expect(reason({ takenAt, at: takenAt + 60_000 })).toBe('ok');
    expect(reason({ takenAt, at: takenAt - 60_001 })).toBe('stale');
    expect(reason({ takenAt, at: takenAt + 60_001 })).toBe('stale');
    expect(reason({ takenAt, at: takenAt - 10_001 }, { ...limits, maxAgeSec: 10 })).toBe('stale');
  });

  it('keeps no time in the future, from a phone whose clock is a few minutes fast', () => {
    const [soon, sooner] = [limits.now + 9 * 60_000, limits.now + 8 * 60_000];
    expect(checkPhotoPosition({ ...good, at: sooner, takenAt: sooner }, limits)).toEqual({ ok: true, value: { ...good, at: limits.now, takenAt: limits.now } });
    // Its age is judged by the phone's own two times, before that.
    expect(checkPhotoPosition({ ...good, at: soon, takenAt: soon - 120_000 }, { ...limits, maxAgeSec: 60 })).toEqual({ ok: false, reason: 'stale' });
  });

  it('allows a phone clock ten minutes ahead, for either time', () => {
    const edge = NOW + MAX_SKEW_MS;
    expect(MAX_SKEW_MS).toBe(600_000);
    expect(reason({ at: edge, takenAt: edge })).toBe('ok');
    expect(reason({ at: edge + 1, takenAt: edge })).toBe('clock');
    expect(reason({ at: edge, takenAt: edge + 1 })).toBe('clock');
  });

  it('comes with a photo at most a day old', () => {
    expect(MAX_PHOTO_AGE_MS).toBe(86_400_000);
    const edge = NOW - MAX_PHOTO_AGE_MS;
    expect(reason({ at: edge, takenAt: edge })).toBe('ok');
    expect(reason({ at: edge - 1, takenAt: edge })).toBe('ok');
    expect(reason({ at: edge, takenAt: edge - 1 })).toBe('old');
  });
});
