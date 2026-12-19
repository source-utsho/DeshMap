import { describe, expect, it } from 'vitest';
import {
  approach,
  circlePx,
  coneWidth,
  compassPoor,
  CONE_MAX,
  CONE_MIN,
  CONE_UNKNOWN,
  compassMoved,
  dotDropPx,
  dotY,
  glideCentre,
  easeAngle,
  easePoint,
  followCentre,
  headingFromAlpha,
  headingFromWebkit,
  metresBetween,
  metresPerPixel,
  nearestOnLine,
  normDeg,
  shortestTurn,
  spokenDistance,
  TURNED_DEG,
  turnTowards,
  type LngLat,
} from './geo-math';

describe('bearings', () => {
  it('normalises any angle into [0, 360)', () => {
    expect(normDeg(0)).toBe(0);
    expect(normDeg(-0)).toBe(0);
    expect(normDeg(360)).toBe(0);
    expect(normDeg(-90)).toBe(270);
    expect(normDeg(725)).toBe(5);
  });

  it('turns the short way round, never more than half a circle', () => {
    expect(shortestTurn(350, 10)).toBe(20);
    expect(shortestTurn(10, 350)).toBe(-20);
    expect(shortestTurn(0, 180)).toBe(180);
    expect(shortestTurn(90, 90)).toBe(0);
    expect(shortestTurn(-170, 170)).toBe(-20);
  });

  it('eases a bearing across north without spinning the long way', () => {
    expect(easeAngle(350, 10, 0.5)).toBeCloseTo(0, 9);
    expect(easeAngle(10, 350, 0.5)).toBeCloseTo(0, 9);
    expect(easeAngle(350, 10, 1)).toBeCloseTo(10, 9);
    // Every step of an easing from 340 to 20 stays inside the 40° between them.
    let b = 340;
    for (let i = 0; i < 60; i++) {
      b = easeAngle(b, 20, approach(16, 150));
      expect(b >= 340 || b <= 20).toBe(true);
    }
    expect(Math.abs(shortestTurn(b, 20))).toBeLessThan(1);
  });

  it('a turn lands on its bearing, however short the frames', () => {
    // Sixty frames a second and faster: the turn from north to 270 ends exactly on 270, not a tenth short.
    for (const dt of [4, 16, 1000 / 60, 40]) {
      let b = 0;
      let frames = 0;
      for (let r = turnTowards(b, 270, approach(dt, 220)); ; r = turnTowards(b, 270, approach(dt, 220))) {
        b = r.bearing;
        frames++;
        if (!r.turning) break;
        expect(frames).toBeLessThan(2000);
      }
      expect(b).toBe(270);
    }
  });

  it('a frame of a turn still under way moves the map, and the last one puts it on the bearing', () => {
    // An eighth of a degree short, in a 16 ms frame: the step is tiny but the turn is not over.
    const r = turnTowards(-90 + 0.125, -90, approach(16, 220));
    expect(r.turning).toBe(true);
    expect(r.bearing).not.toBe(normDeg(-90 + 0.125));
    // Within a tenth of a degree, it is there (normalised as MapLibre's other bearings are not: 270 for -90).
    expect(turnTowards(-90 + TURNED_DEG / 2, -90, 0.01)).toEqual({ bearing: 270, turning: false });
    expect(turnTowards(359.95, 0, 0.5)).toEqual({ bearing: 0, turning: false });
    // Across north, the short way.
    expect(turnTowards(350, 10, 0.5)).toEqual({ bearing: expect.closeTo(0, 9), turning: true });
  });
});

describe('easing', () => {
  it('does not depend on the frame rate', () => {
    // One 48 ms frame moves as far as three 16 ms frames.
    const one = approach(48, 250);
    const three = 1 - (1 - approach(16, 250)) ** 3;
    expect(one).toBeCloseTo(three, 12);
  });

  it('is bounded: nothing overshoots, nothing moves backwards', () => {
    expect(approach(0, 250)).toBe(0);
    expect(approach(-5, 250)).toBe(0);
    expect(approach(1e9, 250)).toBe(1);
    expect(approach(16, 0)).toBe(1);
  });

  it('moves the dot part of the way to the fix', () => {
    const p = easePoint([90, 24], [90.001, 24.002], 0.5);
    expect(p[0]).toBeCloseTo(90.0005, 9);
    expect(p[1]).toBeCloseTo(24.001, 9);
  });
});

describe('distances and pixels', () => {
  it('measures metres on the ground', () => {
    // One thousandth of a degree of latitude is about 111 m.
    expect(metresBetween([90, 24], [90, 24.001])).toBeCloseTo(111.2, 0);
    expect(metresBetween([90.62, 24.02], [90.62, 24.02])).toBe(0);
  });

  it('knows the size of a pixel at a zoom (512 px tiles)', () => {
    // Zoom 15 at Dhaka's latitude: about 2.2 m a pixel.
    expect(metresPerPixel(23.8, 15)).toBeCloseTo(2.23, 1);
    expect(metresPerPixel(23.8, 16)).toBeCloseTo(metresPerPixel(23.8, 15) / 2, 9);
  });

  it('draws the accuracy halo at its true size, within reason', () => {
    expect(circlePx(25, 23.8, 15)).toBeCloseTo((2 * 25) / metresPerPixel(23.8, 15), 6);
    expect(circlePx(50_000, 23.8, 18)).toBe(4096);
  });
});

describe('the follow camera', () => {
  const dot: LngLat = [90.62, 24.02];

  it('keeps the dot in the middle when asked for no drop', () => {
    expect(followCentre(dot, 0, 0, 15)).toEqual(dot);
  });

  it('puts the centre north of the dot on a north-up map, so the dot sits below the middle', () => {
    const c = followCentre(dot, 0, 100, 15);
    expect(c[0]).toBeCloseTo(dot[0], 9);
    expect(c[1]).toBeGreaterThan(dot[1]);
    // 100 px at zoom 15 is about 100 × 2.2 m.
    expect(metresBetween(c, dot)).toBeCloseTo(100 * metresPerPixel(24.02, 15), -1);
  });

  it('puts the centre ahead of the dot in the direction the map is turned to', () => {
    const east = followCentre(dot, 90, 100, 15);
    expect(east[0]).toBeGreaterThan(dot[0]);
    expect(east[1]).toBeCloseTo(dot[1], 6);
    const south = followCentre(dot, 180, 100, 15);
    expect(south[1]).toBeLessThan(dot[1]);
    expect(south[0]).toBeCloseTo(dot[0], 9);
  });

  it('drops the dot two thirds of the way down the visible map', () => {
    // Nothing over the map: a sixth of it below the centre.
    expect(dotDropPx(0, 600, 600)).toBe(100);
    expect(dotDropPx(76, 664, 664)).toBeCloseTo((664 - 76) / 6, 9);
    // The legend over the map's foot ends the view at 240: the dot two thirds down 76–240, here above the camera's centre.
    expect(dotDropPx(76, 240, 355)).toBeCloseTo(76 + (164 * 2) / 3 - (76 + 355) / 2, 9);
    // A view that ends above its top (a tiny window): the dot at the top edge, never outside.
    expect(dotDropPx(100, 50, 300)).toBe(100 - 200);
  });

  it('keeps the dot (and its cone) clear of a card over the top of the map, as far as the view goes', () => {
    // The phone at the half stop: the view from 76 to the legend (229); two thirds down is about 178.
    expect(dotY(76, 229, 355)).toBeCloseTo(178, 0);
    // Nothing in the way: as before.
    expect(dotY(76, 229, 355, 120)).toBeCloseTo(178, 0);
    // A card ends at 171 and the cone needs 56 px above the dot: as low as the view allows, 12 px from its foot.
    expect(dotY(76, 229, 355, 171 + 56 + 6)).toBe(229 - 12);
    // Room enough below the card: exactly under it.
    expect(dotY(76, 600, 600, 500)).toBe(500);
    // A view too small for anything: never higher than two thirds down.
    expect(dotY(76, 90, 90, 400)).toBeCloseTo(76 + (14 * 2) / 3, 9);
  });

  it('glides the camera so the dot comes onto its place on the screen without swinging out first', () => {
    // From the country view (zoom 6.7, centre 23.7N 90.4E) onto a visitor in Savar at zoom 15.
    const dot: LngLat = [90.2759, 23.7721];
    let centre: LngLat = [90.4, 23.7];
    let zoom = 6.7;
    const drop = 100;
    // The dot's distance on the screen from where following puts it, in pixels.
    const offset = (c: LngLat, z: number) => metresBetween(c, followCentre(dot, 0, drop, z)) / metresPerPixel(dot[1], z);
    let last = offset(centre, zoom);
    for (let frame = 0; frame < 120; frame++) {
      const k = 0.1;
      const next = zoom + (15 - zoom) * k;
      centre = glideCentre(centre, followCentre(dot, 0, drop, zoom), zoom, followCentre(dot, 0, drop, next), next, k);
      zoom = next;
      const now = offset(centre, zoom);
      // Never further than in the frame before: it shrinks by the same share every frame.
      expect(now).toBeLessThanOrEqual(last * 0.9 * 1.001 + 1e-6);
      last = now;
    }
    expect(last).toBeLessThan(0.01);
    // Without a change of zoom it is the plain easing of before.
    const a: LngLat = [90.27, 23.77];
    const b: LngLat = [90.28, 23.78];
    const half = glideCentre(a, b, 15, b, 15, 0.5);
    expect(half[0]).toBeCloseTo(90.275, 6);
    expect(half[1]).toBeCloseTo(23.775, 4);
  });
});

describe('the compass', () => {
  it('takes a reading only when it turns the cone by a degree or more, or changes its width', () => {
    expect(compassMoved(null, { heading: 90, accuracy: null })).toBe(true);
    // A phone lying still: tenths of a degree either way change nothing.
    expect(compassMoved({ heading: 90, accuracy: null }, { heading: 90.3, accuracy: null })).toBe(false);
    expect(compassMoved({ heading: 90, accuracy: null }, { heading: 89.7, accuracy: null })).toBe(false);
    expect(compassMoved({ heading: 90, accuracy: null }, { heading: 91, accuracy: null })).toBe(true);
    // Across north, the short way.
    expect(compassMoved({ heading: 359.8, accuracy: null }, { heading: 0.3, accuracy: null })).toBe(false);
    expect(compassMoved({ heading: 359.5, accuracy: null }, { heading: 0.6, accuracy: null })).toBe(true);
    // An iPhone growing less sure: a wider cone (and the calibration hint past 25 degrees).
    expect(compassMoved({ heading: 90, accuracy: 15 }, { heading: 90, accuracy: 15 })).toBe(false);
    expect(compassMoved({ heading: 90, accuracy: 15 }, { heading: 90, accuracy: 20 })).toBe(true);
    expect(compassMoved({ heading: 90, accuracy: 30 }, { heading: 90, accuracy: -1 })).toBe(false);
    expect(compassMoved({ heading: 90, accuracy: 15 }, { heading: 90, accuracy: -1 })).toBe(true);
  });

  it('turns an absolute alpha (counter-clockwise) into a heading (clockwise)', () => {
    expect(headingFromAlpha(0)).toBe(0);
    expect(headingFromAlpha(90)).toBe(270);
    expect(headingFromAlpha(270)).toBe(90);
    // The phone on its side: the top of the screen is the phone's left edge.
    expect(headingFromAlpha(0, 90)).toBe(90);
  });

  it('takes an iPhone heading as it is, turned with the screen', () => {
    expect(headingFromWebkit(45)).toBe(45);
    expect(headingFromWebkit(300, 90)).toBe(30);
  });

  it('sets the cone from the phone’s own estimate, between 30° and 90°', () => {
    expect(coneWidth(null)).toBe(CONE_UNKNOWN);
    expect(coneWidth(5)).toBe(CONE_MIN);
    expect(coneWidth(20)).toBe(40);
    expect(coneWidth(40)).toBe(CONE_MAX);
    // An iPhone says -1 until its compass is calibrated.
    expect(coneWidth(-1)).toBe(CONE_MAX);
  });

  it('calls a compass poor only when the phone says so', () => {
    expect(compassPoor(null)).toBe(false);
    expect(compassPoor(10)).toBe(false);
    expect(compassPoor(-1)).toBe(true);
    expect(compassPoor(30)).toBe(true);
  });
});

describe('distances said aloud', () => {
  it('never gives a metre more than it knows', () => {
    expect(spokenDistance(3)).toEqual({ kind: 'near' });
    expect(spokenDistance(19.9)).toEqual({ kind: 'near' });
    expect(spokenDistance(Number.NaN)).toEqual({ kind: 'near' });
    expect(spokenDistance(23)).toEqual({ kind: 'm', value: 20 });
    expect(spokenDistance(84)).toEqual({ kind: 'm', value: 80 });
    expect(spokenDistance(137)).toEqual({ kind: 'm', value: 150 });
    expect(spokenDistance(260)).toEqual({ kind: 'm', value: 250 });
    expect(spokenDistance(980)).toEqual({ kind: 'km', value: 1 });
    expect(spokenDistance(1260)).toEqual({ kind: 'km', value: 1.3 });
  });
});

describe('nearest point of a road', () => {
  it('finds the foot of the perpendicular on the nearest segment', () => {
    const line: LngLat[] = [
      [90.0, 24.0],
      [90.01, 24.0],
      [90.01, 24.01],
    ];
    const near = nearestOnLine([90.005, 24.001], line)!;
    expect(near.at[0]).toBeCloseTo(90.005, 9);
    expect(near.at[1]).toBeCloseTo(24.0, 9);
    expect(near.metres).toBeCloseTo(111, 0);
  });

  it('takes an end when the point is past it, and a lone point as itself', () => {
    expect(nearestOnLine([89.99, 24], [[90, 24], [90.01, 24]])!.at).toEqual([90, 24]);
    expect(nearestOnLine([90, 24], [[90, 24]])!.metres).toBe(0);
    expect(nearestOnLine([90, 24], [])).toBeNull();
  });
});
