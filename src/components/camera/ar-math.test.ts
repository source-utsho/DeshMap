import { describe, expect, it } from 'vitest';
import type { CameraWork } from '@/lib/map/camera-tile';
import type { LngLat } from '@/components/live/geo-math';
import { bearingTo, cameraHeading, FACING_DEG, layoutCards, listReason, mergeWorks, nearestOf, projectX, readCompass, visibleFov, worksNear, type Near } from './ar-math';
import { shortestTurn } from '@/components/live/geo-math';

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
  it('held upright in landscape, the camera still looks where it looks (screen rotation does not turn it)', () => {
    expect(cameraHeading(0, 0, -90)).toBeCloseTo(90, 5);
    expect(cameraHeading(0, 0, 90)).toBeCloseTo(270, 5);
  });
  it('never jumps: lowering or rolling a phone turns the heading a little per degree (X2 check: 0 at roll 16°, 270 at 18°)', () => {
    for (const alpha of [0, 77, 200])
      for (const beta of [-10, 0, 5, 10, 20, 40, 60, 80, 90])
        for (let gamma = -89; gamma < 89; gamma++) {
          const step = Math.abs(shortestTurn(cameraHeading(alpha, beta, gamma), cameraHeading(alpha, beta, gamma + 1)));
          expect(step, `alpha ${alpha} beta ${beta} gamma ${gamma}`).toBeLessThan(6);
        }
    for (const gamma of [0, 10, 30, 60])
      for (let beta = 0; beta < 90; beta++) {
        const step = Math.abs(shortestTurn(cameraHeading(30, beta, gamma), cameraHeading(30, beta + 1, gamma)));
        expect(step, `beta ${beta} gamma ${gamma}`).toBeLessThan(6);
      }
    // The two cases of the check now sit close together.
    expect(Math.abs(shortestTurn(cameraHeading(0, 0, 16), cameraHeading(0, 0, 18)))).toBeLessThan(10);
  });
  it('upright and tilted up to 30° from upright, exactly the camera’s direction', () => {
    for (const beta of [60, 75, 90, 105, 120]) expect(cameraHeading(30, beta, 0)).toBeCloseTo(330, 5);
  });
});

describe('readCompass', () => {
  const event = (extra: Record<string, unknown>) => ({ type: 'deviceorientation', absolute: false, alpha: null, beta: 90, gamma: 0, ...extra });
  it('an iPhone’s heading as given, with how unsure it is; the same reading in landscape', () => {
    expect(readCompass(event({ webkitCompassHeading: 100, webkitCompassAccuracy: 12 }))).toEqual({ heading: 100, accuracy: 12 });
    expect(readCompass(event({ webkitCompassHeading: 100, webkitCompassAccuracy: 12, beta: 0, gamma: -90 }))).toEqual({ heading: 100, accuracy: 12 });
    expect(readCompass(event({ webkitCompassHeading: -1 }))).toBeNull();
  });
  it('Android: the back camera’s heading from an absolute event, the same as an iPhone facing that way', () => {
    expect(readCompass(event({ type: 'deviceorientationabsolute', alpha: 260, beta: 90, gamma: 0 }))!.heading).toBeCloseTo(100, 5);
    expect(readCompass(event({ type: 'deviceorientationabsolute', alpha: 260, beta: 90, gamma: 0 }))!.accuracy).toBeNull();
    // A relative event carries no north.
    expect(readCompass(event({ alpha: 260 }))).toBeNull();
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
  it('a work split across tiles counts all its sites, whichever tile came first (X2 check: C-2716807)', () => {
    const inA = work('s', { pts: [towards(200, 790), towards(210, 900)] });
    const inB = work('s', { pts: [towards(0, 3)] });
    const other = work('o', { pts: [towards(90, 200)] });
    const ab = worksNear(HERE, [inA, other, inB]);
    const ba = worksNear(HERE, [inB, other, inA]);
    expect(ab.map((n) => n.work.rid)).toEqual(['s', 'o']);
    expect(ba.map((n) => n.work.rid)).toEqual(['s', 'o']);
    expect(ab[0].metres).toBeLessThan(5);
    expect(ba[0].metres).toBeCloseTo(ab[0].metres, 5);
    expect(ba[0].bearing).toBeCloseTo(ab[0].bearing, 5);
  });
  it('merging keeps each site and road once', () => {
    const line: LngLat[] = [towards(0, 100), towards(10, 200)];
    const merged = mergeWorks([work('m', { pts: [towards(0, 10)], lines: [line] }), work('m', { pts: [towards(0, 10), towards(90, 10)], lines: [line.map((p) => [p[0], p[1]] as LngLat)] }), work('n')]);
    expect(merged.map((w) => w.rid)).toEqual(['m', 'n']);
    expect(merged[0].pts).toHaveLength(2);
    expect(merged[0].lines).toHaveLength(1);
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
  it('the work faced keeps its card when near works at the edge would take its room; the rest are counted (X2 check)', () => {
    // The check's case: two works 145 m away clamped at the right edge, a far one nearly straight ahead.
    const tall = { ...view, top: 112, bottom: 560, cardH: 112, cardW: 236 };
    const list = [near('n1', 24, 140), near('n2', 24.2, 145), near('n3', 23, 150), near('far', 7.7, 809)];
    const out = layoutCards(list, 10, tall);
    const rids = out.placed.map((p) => p.rid);
    expect(rids).toContain('far');
    expect(Math.abs(out.placed.find((p) => p.rid === 'far')!.rel)).toBeLessThanOrEqual(FACING_DEG);
    // Every work in view is either drawn or counted; none is silently gone.
    expect(out.placed.length + out.hidden).toBe(4);
    expect(out.hidden).toBeGreaterThan(0);
    expect(out.left + out.right).toBe(0);
  });
  it('past six, the works in view are counted as hidden', () => {
    const many = Array.from({ length: 9 }, (_, i) => near(`w${i}`, -18 + i * 4.5, 100 + i * 100));
    const wide = { ...view, width: 2000, cardW: 150 };
    const out = layoutCards(many, 0, wide);
    expect(out.placed.length).toBe(6);
    expect(out.placed.length + out.hidden).toBe(9);
  });
  it('reduced motion: no scaling', () => {
    expect(layoutCards([near('a', 0, 900)], 0, view, { reduced: true }).placed[0].scale).toBe(1);
  });
});
