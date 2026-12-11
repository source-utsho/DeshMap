import { describe, expect, it } from 'vitest';
import type { CameraWork } from '@/lib/map/camera-tile';
import type { LngLat } from '@/components/live/geo-math';
import { bearingTo, cameraHeading, layoutCards, listReason, nearestOf, projectX, visibleFov, worksNear, type Near } from './ar-math';

const HERE: LngLat = [90.4, 23.8];
/** A point `m` metres from HERE towards a bearing (flat earth: fine over a kilometre). */
function towards(bearing: number, m: number): LngLat {
  const r = (bearing * Math.PI) / 180;
  return [HERE[0] + (Math.sin(r) * m) / (111_320 * Math.cos((HERE[1] * Math.PI) / 180)), HERE[1] + (Math.cos(r) * m) / 111_320];
}
function work(rid: string, extra: Partial<CameraWork> = {}): CameraWork {
  return { rid, st: 'under_way', wt: 'road', bs: 'typed', hb: null, he: null, ti: null, v: null, vk: null, d: null, ...extra };
}

describe('bearingTo', () => {
  it('gives the compass direction of the other point', () => {
    expect(bearingTo(HERE, towards(0, 500))).toBeCloseTo(0, 0);
    expect(bearingTo(HERE, towards(90, 500))).toBeCloseTo(90, 0);
    expect(bearingTo(HERE, towards(225, 500))).toBeCloseTo(225, 0);
    expect(bearingTo(HERE, towards(359, 800))).toBeCloseTo(359, 0);
  });
});

describe('cameraHeading', () => {
  it('held upright, the back camera looks where the top pointed when flat (alpha counter-clockwise)', () => {
    expect(cameraHeading(0, 90, 0)).toBeCloseTo(0, 5);
    expect(cameraHeading(90, 90, 0)).toBeCloseTo(270, 5);
    expect(cameraHeading(270, 90, 0)).toBeCloseTo(90, 5);
  });
  it('does not change with the tilt forward or back while upright-ish', () => {
    expect(cameraHeading(30, 70, 0)).toBeCloseTo(330, 5);
    expect(cameraHeading(30, 110, 0)).toBeCloseTo(330, 5);
  });
  it('a phone rolled sideways turns the camera', () => {
    // Flat with its top to the north, rolled onto its right edge (gamma 90): the screen faces east, the camera west.
    expect(cameraHeading(0, 0, 90)).toBeCloseTo(270, 5);
  });
  it('lying flat: the camera looks at the ground, so the top of the phone is used', () => {
    expect(cameraHeading(45, 0, 0)).toBeCloseTo(315, 5);
  });
});

describe('visibleFov', () => {
  it('a portrait picture filling a tall pane shows less than its short side', () => {
    const fov = visibleFov(480, 640, 360, 692);
    expect(fov).toBeGreaterThan(30);
    expect(fov).toBeLessThan(52);
  });
  it('a landscape picture in a landscape pane shows its long side', () => {
    expect(visibleFov(640, 480, 640, 480)).toBeCloseTo(66, 0);
  });
  it('falls back when nothing is known yet', () => {
    expect(visibleFov(0, 0, 360, 692)).toBe(40);
  });
});

describe('projectX', () => {
  it('straight ahead is the middle, the edge of the view is the edge of the pane', () => {
    expect(projectX(0, 40, 360)).toBe(180);
    expect(projectX(19.99, 40, 360)!).toBeCloseTo(360, 0);
    expect(projectX(-10, 40, 360)!).toBeLessThan(180);
    expect(projectX(20, 40, 360)).toBeNull();
    expect(projectX(-170, 40, 360)).toBeNull();
  });
});

describe('nearestOf / worksNear', () => {
  it('a road counts by its nearest point', () => {
    const road = work('R', { lines: [[towards(270, 200), towards(90, 200)].map((p) => [p[0], p[1] + 100 / 111_320] as LngLat)] });
    const n = nearestOf(HERE, road)!;
    expect(n.metres).toBeCloseTo(100, -1);
    expect(n.bearing).toBeCloseTo(0, 0);
    expect(n.line).toBe(true);
  });
  it('keeps works within a kilometre, nearest first, an open tender first at the same distance, each once', () => {
    const list = worksNear(HERE, [
      work('far', { pts: [towards(10, 1200)] }),
      work('b', { pts: [towards(10, 300)] }),
      work('a', { pts: [towards(50, 120)] }),
      work('t', { pts: [towards(80, 302)], st: 'tender_open' }),
      work('a', { pts: [towards(50, 120)] }),
    ]);
    expect(list.map((n) => n.work.rid)).toEqual(['a', 't', 'b']);
  });
  it('a work with several sites is as near as its nearest', () => {
    const n = nearestOf(HERE, work('m', { pts: [towards(0, 900), towards(180, 50)] }))!;
    expect(n.metres).toBeCloseTo(50, 0);
    expect(n.bearing).toBeCloseTo(180, 0);
  });
});

describe('listReason', () => {
  it('cards float only with a compass, a good one, and a good position', () => {
    expect(listReason({ seen: true, accuracy: null }, 10)).toBeNull();
    expect(listReason({ seen: true, accuracy: 15 }, 10)).toBeNull();
    expect(listReason({ seen: false, accuracy: null }, 10)).toBe('compass');
    expect(listReason({ seen: true, accuracy: 35 }, 10)).toBe('poorCompass');
    expect(listReason({ seen: true, accuracy: -1 }, 10)).toBe('poorCompass');
    expect(listReason({ seen: true, accuracy: 10 }, 80)).toBe('gps');
  });
});

describe('layoutCards', () => {
  const view = { width: 360, height: 692, fov: 40, cardW: 200, cardH: 80, top: 56, bottom: 520 };
  const near = (rid: string, bearing: number, metres: number): Near => ({ work: work(rid), bearing, metres, line: false });

  it('stands a card at its direction, nearer lower', () => {
    const { placed } = layoutCards([near('a', 0, 100), near('b', 10, 800)], 0, view);
    const a = placed.find((p) => p.rid === 'a')!;
    const b = placed.find((p) => p.rid === 'b')!;
    expect(a.x + (200 * a.scale) / 2).toBeCloseTo(180, 0);
    expect(b.y).toBeLessThan(a.y);
    expect(b.scale).toBeLessThan(a.scale);
  });
  it('turning the phone moves the card the other way', () => {
    const facingNorth = layoutCards([near('a', 5, 100)], 0, view).placed[0];
    const turnedRight = layoutCards([near('a', 5, 100)], 10, view).placed[0];
    expect(turnedRight.x).toBeLessThan(facingNorth.x);
    expect(turnedRight.rel).toBeCloseTo(-5, 5);
  });
  it('cards never overlap: a later one steps up', () => {
    const { placed } = layoutCards([near('a', 0, 100), near('b', 1, 110), near('c', -1, 120)], 0, view);
    expect(placed).toHaveLength(3);
    for (const p of placed)
      for (const q of placed) {
        if (p === q) continue;
        const overlap = p.x < q.x + 200 * q.scale && p.x + 200 * p.scale > q.x && p.y < q.y + 80 * q.scale && p.y + 80 * p.scale > q.y;
        expect(overlap).toBe(false);
      }
  });
  it('works outside the view gather at the edges; at most six cards; none above the top', () => {
    const many = Array.from({ length: 9 }, (_, i) => near(`w${i}`, (i - 4) * 2, 100 + i * 100));
    const out = layoutCards([...many, near('l', 300, 100), near('r', 60, 100)], 0, view);
    expect(out.left).toBe(1);
    expect(out.right).toBe(1);
    expect(out.placed.length).toBeLessThanOrEqual(6);
    for (const p of out.placed) expect(p.y).toBeGreaterThanOrEqual(view.top);
  });
  it('reduced motion: no scaling', () => {
    expect(layoutCards([near('a', 0, 900)], 0, view, { reduced: true }).placed[0].scale).toBe(1);
  });
});
