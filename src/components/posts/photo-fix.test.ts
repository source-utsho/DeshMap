import { describe, expect, it, vi } from 'vitest';
import { checkPhotoPosition } from '@/lib/posts/photo-position';
import { inPhoneTime, NO_CLOCKS, waitsFor, type TimedPosition } from './photo-fix';

// The server's check touches no database: the files beside it that do are stood in for (as photo-position.test.ts).
vi.mock('@/lib/db', () => ({ sql: undefined }));
vi.mock('@/lib/auth/area', () => ({}));
vi.mock('@/lib/contrib/places', () => ({}));

// How old a position is, by the phone's clock alone (docs/specs/network-3-posts, C10, C11). The way to
// the camera is post-cam.test.ts, the screen e2e/net3-photo.spec.ts.

const LIMITS = { maxAccuracyM: 5000, maxAgeSec: 60 };
const NOW = Date.UTC(2026, 11, 25, 8, 0, 0);
const HERE = { lat: 24.1, lng: 90.5, accuracy: 12 };

/** Readings one after another, each as [when it came, its own time], in seconds from NOW; and the time each got in the phone's clock. */
function times(...readings: [came: number, own: number][]): (number | null)[] {
  let clocks = NO_CLOCKS;
  return readings.map(([came, own]) => {
    const read = inPhoneTime(clocks, { ...HERE, timestamp: NOW + own * 1000 }, NOW + came * 1000, LIMITS);
    clocks = read.clocks;
    return read.position && (read.position.at - NOW) / 1000;
  });
}

describe('the time of a position, in the phone’s time', () => {
  it('is its own when that is near the phone’s, and never later than now', () => {
    expect(times([0, 0], [1, 0.8], [40, -20], [41, 41.5], [42, 60])).toEqual([0, 0.8, -20, 41, 42]);
  });

  it('is not known for an old one that the browser had at hand: it counts for nothing, and the next is taken', () => {
    expect(times([0, -600], [2, 1.5])).toEqual([null, 1.5]);
  });

  it.each([
    ['fast', -300],
    ['slow', 300],
    ['a day slow', 86_400],
  ])('is the time it came when the next one stands as far off: the phone’s clock is %s', (_, off) => {
    expect(times([0, off], [1, off + 0.9], [2, off + 2], [30, off + 10], [31, off + 32])).toEqual([null, 1, 2, 10.1, 31]);
  });

  it('is not made up from an old one that is handed out again and again', () => {
    expect(times([0, -300], [1, -300], [2, -300], [3, 3])).toEqual([null, null, null, 3]);
  });

  it('or from old ones that come all at once', () => {
    expect(times([0, -303], [0.01, -302], [0.02, -301], [0.03, -300], [1, 1])).toEqual([null, null, null, null, 1]);
  });

  it('or from two that stand differently far off', () => {
    expect(times([0, -600], [1, -300], [2, -90])).toEqual([null, null, null]);
  });

  it('is known although readings come faster than two can be told apart', () => {
    expect(times([0, -300], [0.2, -299.8], [0.4, -299.6], [0.6, -299.4], [0.8, -299.2])).toEqual([null, null, null, 0.6, 0.8]);
  });

  it('a known difference of the clocks makes no old position new', () => {
    expect(times([0, -300], [1, -299], [70, -291], [71, -229])).toEqual([null, 1, null, 71]);
  });

  it('ends at the limit of the settings', () => {
    expect(times([60, 0])).toEqual([0]);
    expect(times([60.001, 0])).toEqual([null]);
    expect(inPhoneTime(NO_CLOCKS, { ...HERE, timestamp: NOW - 60_000 }, NOW, { ...LIMITS, maxAgeSec: 30 }).position).toBeNull();
  });

  it('is in whole milliseconds, as the server takes it, with nothing else of the reading', () => {
    const reading = { ...HERE, timestamp: NOW - 0.4, altitude: 9, heading: 1 };
    expect(inPhoneTime(NO_CLOCKS, reading, NOW, LIMITS).position).toEqual({ ...HERE, at: NOW });
  });

  it('a reading without numbers is none', () => {
    for (const broken of [{ lat: NaN }, { lng: Infinity }, { accuracy: -1 }, { accuracy: NaN }, { timestamp: NaN }]) {
      expect(inPhoneTime(NO_CLOCKS, { ...HERE, timestamp: NOW, ...broken }, NOW, LIMITS)).toEqual({ clocks: NO_CLOCKS, position: null });
    }
  });
});

describe('what the shutter waits for', () => {
  const at = (change: Partial<TimedPosition>) => waitsFor({ ...HERE, at: NOW, ...change }, NOW, LIMITS);

  it('nothing, with a position of this minute that is good enough', () => {
    expect(at({})).toBeNull();
    expect(at({ at: NOW - 60_000, accuracy: 5000 })).toBeNull();
  });

  it('a first one; a new one after 60 seconds; a better one past the limit', () => {
    expect(waitsFor(null, NOW, LIMITS)).toBe('none');
    expect(at({ at: NOW - 61_000 })).toBe('old');
    expect(at({ accuracy: 6000 })).toBe('rough');
    expect(at({ lat: 28.6, lng: 77.2 })).toBe('outside');
    expect(at({ at: NOW - 61_000, accuracy: 6000 })).toBe('old');
  });

  it('a better one also when a rough one lies abroad: near the border the phone may be on this side', () => {
    expect(at({ lat: 24.1, lng: 87.5, accuracy: 40_000 })).toBe('rough');
    expect(at({ lat: 24.1, lng: 87.5, accuracy: 5000 })).toBe('outside');
  });

  it('a new one when the phone’s clock was turned back meanwhile', () => {
    expect(at({ at: NOW + 61_000 })).toBe('old');
  });

  it('keeps to the settings it is given, and lets nothing through without them', () => {
    expect(waitsFor({ ...HERE, at: NOW - 31_000 }, NOW, { maxAccuracyM: 5000, maxAgeSec: 30 })).toBe('old');
    expect(waitsFor({ ...HERE, at: NOW }, NOW, { maxAccuracyM: 10, maxAgeSec: 60 })).toBe('rough');
    expect(waitsFor({ ...HERE, at: NOW }, NOW, { maxAccuracyM: NaN, maxAgeSec: 60 })).toBe('rough');
    expect(waitsFor({ ...HERE, at: NOW }, NOW, { maxAccuracyM: 5000, maxAgeSec: NaN })).toBe('old');
  });

  it('lets through what the server takes, and nothing else', () => {
    for (const lat of [20.4, 20.5, 24, 26.7, 26.8]) {
      for (const lng of [87.9, 87.95, 90, 92.75, 92.8]) {
        for (const accuracy of [0, 5000, 5000.5]) {
          for (const age of [-60_001, -60_000, 0, 60_000, 60_001]) {
            const position = { lat, lng, accuracy, at: NOW - age };
            const server = checkPhotoPosition({ ...position, takenAt: NOW }, { ...LIMITS, now: NOW });
            expect(waitsFor(position, NOW, LIMITS) === null, JSON.stringify(position)).toBe(server.ok);
          }
        }
      }
    }
  });
});
