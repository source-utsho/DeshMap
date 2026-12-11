import { describe, expect, it } from 'vitest';
import { decodePlace, encodeRing, type GeoPlace } from '@/lib/map/geo-codec';
import { CrossingTracker, CROSSING_RULES, insideBy, StillDetector, type AreaFix } from './crossing';
import { metresBetween } from './geo-math';

/** A square place, `size` degrees a side, from its south-west corner. */
function square(id: string, w: number, s: number, size: number): GeoPlace {
  const ring = [
    [w, s],
    [w + size, s],
    [w + size, s + size],
    [w, s + size],
    [w, s],
  ] as [number, number][];
  return decodePlace({ id, t: 'union', p: null, bn: id, en: id, b: [w, s, w + size, s + size], g: [encodeRing(ring)] });
}

describe('insideBy', () => {
  const place = square('UN-1', 90, 24, 0.01);

  it('measures how far inside the edge a point is', () => {
    // 0.001° north of the south edge, well away from the others: about 111 m.
    expect(insideBy(place, [90.005, 24.001])).toBeCloseTo(111, -1);
    // The middle: half of 0.01° of longitude at 24°N (about 508 m) is nearer than half of latitude.
    expect(insideBy(place, [90.005, 24.005])).toBeCloseTo(508, -1);
  });

  it('is negative outside', () => {
    expect(insideBy(place, [90.005, 23.999])).toBeCloseTo(-111, -1);
  });
});

const at = (s: number) => s * 1000;
const fix = (areaId: string | null, s: number, inside = 120, accuracy = 20): AreaFix => ({ areaId, inside, accuracy, at: at(s) });

describe('CrossingTracker', () => {
  it('names the first place from one good fix (no line was crossed: a phone standing still gives no second)', () => {
    const t = new CrossingTracker();
    expect(t.update(fix('UN-A', 0))).toEqual({ areaId: 'UN-A', probably: false, first: true });
    expect(t.area).toBe('UN-A');
    expect(t.update(fix('UN-A', 1))).toBeNull();
  });

  it('announces a crossing after two fixes in a row past the line', () => {
    const t = new CrossingTracker();
    t.update(fix('UN-A', 0));
    t.update(fix('UN-A', 1));
    expect(t.update(fix('UN-B', 2))).toBeNull();
    expect(t.update(fix('UN-B', 3))).toEqual({ areaId: 'UN-B', probably: false, first: false });
  });

  it('does not flap on a border road: a fix less than 50 m inside does not count', () => {
    const t = new CrossingTracker();
    t.update(fix('UN-A', 0));
    t.update(fix('UN-A', 1));
    for (let s = 2; s < 40; s += 2) {
      expect(t.update(fix('UN-B', s, 30))).toBeNull();
      expect(t.update(fix('UN-A', s + 1, 30))).toBeNull();
    }
    expect(t.area).toBe('UN-A');
  });

  it('needs the two fixes in a row: one in the old place between them starts again', () => {
    const t = new CrossingTracker();
    t.update(fix('UN-A', 0));
    t.update(fix('UN-A', 1));
    expect(t.update(fix('UN-B', 2))).toBeNull();
    expect(t.update(fix('UN-A', 3))).toBeNull();
    expect(t.update(fix('UN-B', 4))).toBeNull();
    expect(t.update(fix('UN-B', 5))?.areaId).toBe('UN-B');
  });

  it('ignores fixes worse than 100 m', () => {
    const t = new CrossingTracker();
    expect(t.update(fix('UN-A', 0, 500, 150))).toBeNull();
    expect(t.update(fix('UN-A', 1, 500, 150))).toBeNull();
    expect(t.area).toBeNull();
    expect(t.update(fix('UN-A', 2, 500, 99))?.areaId).toBe('UN-A');
  });

  it('says "probably" while the accuracy circle still reaches over the line', () => {
    const t = new CrossingTracker();
    expect(t.update(fix('UN-A', 0, 70, 80))).toEqual({ areaId: 'UN-A', probably: true, first: true });
  });

  it('says a place at most once in ten minutes, while still following where you are', () => {
    const t = new CrossingTracker();
    t.update(fix('UN-A', 0));
    t.update(fix('UN-A', 1));
    t.update(fix('UN-B', 2));
    expect(t.update(fix('UN-B', 3))?.areaId).toBe('UN-B');
    t.update(fix('UN-A', 60));
    expect(t.update(fix('UN-A', 61))).toBeNull();
    expect(t.area).toBe('UN-A');
    t.update(fix('UN-B', 120));
    expect(t.update(fix('UN-B', 121))).toBeNull();
    // Past ten minutes since it was said, it is said again.
    t.update(fix('UN-A', 300));
    t.update(fix('UN-A', 301));
    t.update(fix('UN-B', 3 + CROSSING_RULES.repeatMs / 1000));
    expect(t.update(fix('UN-B', 4 + CROSSING_RULES.repeatMs / 1000))?.areaId).toBe('UN-B');
  });

  it('keeps its place through a fix with no place (a river, a gap between outlines)', () => {
    const t = new CrossingTracker();
    t.update(fix('UN-A', 0));
    t.update(fix('UN-A', 1));
    expect(t.update(fix(null, 2))).toBeNull();
    expect(t.area).toBe('UN-A');
  });

  it('starts afresh after a reset, without repeating a place just said', () => {
    const t = new CrossingTracker();
    t.update(fix('UN-A', 0));
    t.update(fix('UN-A', 1));
    t.reset();
    expect(t.area).toBeNull();
    expect(t.update(fix('UN-A', 5))).toBeNull();
    expect(t.area).toBe('UN-A');
  });
});

describe('StillDetector', () => {
  it('calls the phone still after 30 s within a small circle, and moving again when it leaves it', () => {
    const d = new StillDetector();
    expect(d.update([90, 24], 10, 0, metresBetween)).toBe('moving');
    expect(d.update([90.00005, 24], 10, 10_000, metresBetween)).toBe('moving');
    expect(d.update([90, 24.00005], 10, 30_000, metresBetween)).toBe('still');
    // 30 m away: moving.
    expect(d.update([90, 24.00027], 10, 31_000, metresBetween)).toBe('moving');
  });

  it('lets a rough fix wander further before it counts as moving, up to 50 m', () => {
    const d = new StillDetector();
    d.update([90, 24], 40, 0, metresBetween);
    // 33 m: inside a 40 m circle.
    expect(d.update([90, 24.0003], 40, 30_000, metresBetween)).toBe('still');
    const e = new StillDetector();
    e.update([90, 24], 500, 0, metresBetween);
    // 67 m: past the 50 m cap.
    expect(e.update([90, 24.0006], 500, 30_000, metresBetween)).toBe('moving');
  });
});
