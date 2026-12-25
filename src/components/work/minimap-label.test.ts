import { describe, expect, it } from 'vitest';
import { fitProjection, pathOf } from './minimap';
import { discWidth, inArea, MAP_WIDTHS, NAME_HALF_HEIGHT, nameOnAreas, nameRect, nameStyle, nameWidth, outlineOf, placeNames, ringRect, type NameSpot, type Outline } from './minimap-label';

/** A rectangle in percent of the picture, as one ring. */
const rect = (left: number, top: number, right: number, bottom: number): [number, number][] => [
  [left, top],
  [right, top],
  [right, bottom],
  [left, bottom],
];
/** An area that covers the whole picture: the old tests' world, where only rings and edges count. */
const WHOLE: Outline = [rect(-1, -1, 101, 101)];

/** The middle of a name's box, in percent, at width `w`. */
const middle = (s: NameSpot, w: number) => {
  const b = nameRect(s, w);
  return { x: ((b.left + b.right) / 2 / w) * 100, y: ((b.top + b.bottom) / 2 / ((w * 5) / 8)) * 100 };
};

/** Repeatable random numbers. */
function random(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

const NAMES = ['Amtali', 'আমতলী', 'Dakshin Paschim Baniyachang', 'Chapai Nababganj Paurashava', 'চাঁপাই নাবাবগঞ্জ পৌরসভা', 'কুমিল্লা দক্ষিণ পৌরসভা'];
const WIDTHS = Array.from({ length: 43 }, (_, i) => 280 + i * 10);
const inRange = (next: () => number) => 7 + next() * 86; // the frame's margin keeps points off the very edge

describe('names on a small map with rings', () => {
  it('never meet a ring and are whole inside the picture, at any width: 6,000 random maps', () => {
    const next = random(20261225);
    let moved = 0;
    let omitted = 0;
    for (let i = 0; i < 6000; i++) {
      const name = { name: NAMES[i % NAMES.length], x: inRange(next), y: inRange(next), area: WHOLE };
      // two rings on every third map; on every second the first is close to the name
      const close = i % 2 ? { x: name.x + (next() - 0.5) * 20, y: name.y + (next() - 0.5) * 16 } : { x: inRange(next), y: inRange(next) };
      const rings = i % 3 ? [close] : [close, { x: inRange(next), y: inRange(next) }];
      const [spot] = placeNames([name], rings, 'Barguna District');
      // No clean spot (the frame's name or the inset in the way): left out, never on top of them.
      if (!spot) {
        omitted++;
        continue;
      }
      if (spot.y !== name.y || spot.dy !== 0) moved++;
      for (const w of WIDTHS) {
        const box = nameRect(spot, w);
        const ok = box.left >= 0 && box.right <= w && box.top >= 0 && box.bottom <= (w * 5) / 8;
        const clash = rings.some((r) => {
          const c = ringRect(r, w);
          return box.left < c.right && c.left < box.right && box.top < c.bottom && c.top < box.bottom;
        });
        if (!ok || clash) throw new Error(`map ${i} at ${w}px: ${JSON.stringify({ name, rings, spot, box })}`);
      }
    }
    expect(moved).toBeGreaterThan(1000);
    expect(omitted).toBeLessThan(300);
  });

  it('a name no ring touches stays at its own spot', () => {
    expect(placeNames([{ name: 'Amtali', x: 50, y: 50, area: WHOLE }], [{ x: 20, y: 30 }], 'Barguna District')).toEqual([{ x: 50, y: 50, dy: 0, half: Math.ceil(nameWidth('Amtali') / 2) }]);
  });

  it('a name under a ring goes just above or below it', () => {
    const [spot] = placeNames([{ name: 'Amtali', x: 50, y: 50, area: WHOLE }], [{ x: 50, y: 49 }], 'Barguna District');
    expect(spot).toMatchObject({ x: 50, y: 49, dy: 9 + 2 + NAME_HALF_HEIGHT });
    expect(nameStyle(spot!).top).toBe('calc(49% + 22px)');
  });

  it('two names do not land on each other', () => {
    const spots = placeNames(
      [
        { name: 'Amtali', x: 50, y: 50, area: WHOLE },
        { name: 'Taltali', x: 50, y: 54, area: WHOLE },
      ],
      [{ x: 50, y: 52 }],
      'Barguna District',
    );
    for (const w of MAP_WIDTHS) {
      const [a, b] = spots.map((s) => nameRect(s!, w));
      expect(a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left).toBe(true);
    }
  });
});

describe('a moved name and a name that keeps its own spot', () => {
  const meets = (p: NameSpot, q: NameSpot) =>
    MAP_WIDTHS.some((w) => {
      const [a, b] = [nameRect(p, w), nameRect(q, w)];
      return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    });
  const A = { name: 'Amtali', x: 50, y: 50, area: WHOLE };
  const ring = [{ x: 50, y: 50 }];

  it('the moved name keeps clear of a later name that stays, and the order of the names changes nothing', () => {
    // B keeps its own spot, up and to the left, right where A would go above the ring on a phone.
    const B = { name: 'Taltali', x: 30, y: 30, area: WHOLE };
    const [a, b] = placeNames([A, B], ring, 'Barguna District');
    const [b2, a2] = placeNames([B, A], ring, 'Barguna District');
    expect(b).toMatchObject({ x: 30, y: 30, dy: 0 });
    expect(a).not.toMatchObject({ x: 50, y: 50, dy: -22 });
    expect(meets(a!, b!)).toBe(false);
    expect([a2, b2]).toEqual([a, b]);
  });

  it('a moved name whose only allowed spot is on another name is left out, in either order', () => {
    // A's place is short: just below the ring is its one spot, and B's long name stays right there.
    const short: Outline = [rect(35, 30, 65, 58)];
    const A2 = { name: 'Amtali', x: 50, y: 40, area: short };
    const B = { name: 'Dakshin Paschim Baniyachang', x: 50, y: 54, area: WHOLE };
    const at = [{ x: 50, y: 40 }];
    expect(placeNames([A2], at, 'Barguna District')[0]).toMatchObject({ x: 50, y: 40, dy: 22 });
    expect(placeNames([A2, B], at, 'Barguna District')).toEqual([null, { x: 50, y: 54, dy: 0, half: Math.ceil(nameWidth(B.name) / 2) }]);
    expect(placeNames([B, A2], at, 'Barguna District')).toEqual([{ x: 50, y: 54, dy: 0, half: Math.ceil(nameWidth(B.name) / 2) }, null]);
  });

  it('a moved name whose only allowed spot is on the frame’s name is left out', () => {
    // A low place along the bottom edge: beside the ring is free with a short frame name, under a long one it is not.
    const low: Outline = [rect(2, 78, 60, 98)];
    const C = { name: 'Amtali', x: 20, y: 90, area: low };
    const at = [{ x: 20, y: 90 }];
    expect(placeNames([C], at, 'X')[0]).not.toBeNull();
    expect(placeNames([C], at, 'Dakshin Paschim Baniyachang District')).toEqual([null]);
  });

  it('never lands on the other name, in either order: B anywhere on a grid round A', () => {
    for (let i = -20; i <= 20; i += 2)
      for (let j = -20; j <= 20; j += 2) {
        const B = { name: 'Taltali', x: 50 + i, y: 50 + j, area: WHOLE };
        const [a, b] = placeNames([A, B], ring, 'Barguna District');
        const [b2, a2] = placeNames([B, A], ring, 'Barguna District');
        expect([a2, b2]).toEqual([a, b]);
        if (a && b && b.dy === 0 && b.x === B.x && b.y === B.y) expect(meets(a, b)).toBe(false);
      }
  });
});

describe('names stay on their own shaded area', () => {
  const name = (x: number, y: number, area: Outline) => ({ name: 'Amtali', x, y, area });

  it('a name no ring is in the way of keeps its own spot, as on the map without a ring, even wider than its place', () => {
    const tiny: Outline = [rect(48, 48, 52, 52)];
    expect(placeNames([name(50, 50, tiny)], [{ x: 20, y: 30 }], 'Barguna District')).toEqual([{ x: 50, y: 50, dy: 0, half: Math.ceil(nameWidth('Amtali') / 2) }]);
  });

  it('a name under a ring whose every free spot has its middle off its area is left out', () => {
    // A place just big enough for its name: the ring takes the middle, and every way out is off it.
    const small: Outline = [rect(40, 40, 60, 60)];
    expect(placeNames([name(50, 50, small)], [{ x: 50, y: 50 }], 'Barguna District')).toEqual([null]);
    // The same map with the whole picture as the place: there was room, only not on the place.
    expect(placeNames([name(50, 50, WHOLE)], [{ x: 50, y: 50 }], 'Barguna District')[0]).not.toBeNull();
  });

  it('prefers more of the name on its place to a nearer spot', () => {
    // A narrow neck above, a wide body below: above the ring is nearer, below holds the whole name.
    const neck: Outline = [
      [
        [47, 20],
        [53, 20],
        [53, 50],
        [70, 50],
        [70, 90],
        [30, 90],
        [30, 50],
        [47, 50],
      ],
    ];
    expect(placeNames([name(50, 50, neck)], [{ x: 50, y: 51 }], 'Barguna District')[0]).toMatchObject({ x: 50, y: 51, dy: 22 });
    // On the whole picture both hold the whole name, and the nearer one, above, wins.
    expect(placeNames([name(50, 50, WHOLE)], [{ x: 50, y: 51 }], 'Barguna District')[0]).toMatchObject({ x: 50, y: 51, dy: -22 });
  });

  it('on a map of two places, a moved name never holds more of itself on the other place than on its own', () => {
    // A narrow place beside a wide one: above or below the ring, most of the name would lie on the wide one.
    const narrow: Outline = [rect(46, 10, 51, 90)];
    const wide: Outline = [rect(51, 10, 95, 90)];
    // With the neighbour unshaded, the name's middle on the narrow place is enough.
    const [alone] = placeNames([name(48.5, 50, narrow)], [{ x: 48.5, y: 50 }], 'Barguna District');
    expect(alone).not.toBeNull();
    // Just above the ring, on a phone, 3 of its points are on its own place and 12 on the other.
    const above = { x: 48.5, y: 50, dy: -22, half: Math.ceil(nameWidth('Amtali') / 2) };
    expect(nameOnAreas(nameRect(above, 280), 280, narrow, [wide])).toEqual({ middle: true, own: 3, other: 12 });
    // With the neighbour shaded too, no spot passes at every width: the name is left out.
    expect(placeNames([name(48.5, 50, narrow)], [{ x: 48.5, y: 50 }], 'Barguna District', [narrow, wide])).toEqual([null]);
    // The neighbour's own name is not held to the narrow place's shape.
    const [, its] = placeNames([name(48.5, 50, narrow), { name: 'Taltali', x: 75, y: 50, area: wide }], [{ x: 48.5, y: 50 }], 'Barguna District', [narrow, wide]);
    expect(its).toMatchObject({ x: 75, y: 50, dy: 0 });
  });

  it('takes the nearest free spot that is on its area', () => {
    // A tall place: above the ring is off it on a phone, below is on it at every width.
    const tall: Outline = [rect(35, 30, 65, 90)];
    const [spot] = placeNames([name(50, 40, tall)], [{ x: 50, y: 40 }], 'Barguna District');
    expect(spot).toMatchObject({ x: 50, y: 40, dy: 22 });
    // On the whole picture the nearest is above, which comes first.
    expect(placeNames([name(50, 40, WHOLE)], [{ x: 50, y: 40 }], 'Barguna District')[0]).toMatchObject({ x: 50, y: 40, dy: -22 });
  });

  it('an L-shaped place: the name stays in the L, never in the corner it lacks', () => {
    // An L: a tall arm on the left and a wide arm along the bottom; the top right is a neighbour.
    const ell: Outline = [
      [
        [10, 10],
        [40, 10],
        [40, 65],
        [90, 65],
        [90, 92],
        [10, 92],
      ],
    ];
    const [spot] = placeNames([name(25, 78, ell)], [{ x: 25, y: 78 }], 'Barguna District');
    expect(spot).not.toBeNull();
    for (const w of MAP_WIDTHS) {
      const m = middle(spot!, w);
      expect(inArea(m.x, m.y, ell)).toBe(true);
      expect(m.x > 40 && m.y < 65).toBe(false);
    }
  });

  it('a place in two parts: the name may go to the other part, never to the water between', () => {
    // A small island holds the ring and nothing else; the mainland has room.
    const parts: Outline = [rect(42, 42, 58, 58), rect(5, 70, 60, 95)];
    const [spot] = placeNames([name(50, 50, parts)], [{ x: 50, y: 50 }], 'Barguna District');
    expect(spot).not.toBeNull();
    for (const w of MAP_WIDTHS) {
      const m = middle(spot!, w);
      expect(m.y).toBeGreaterThan(70);
      expect(inArea(m.x, m.y, parts)).toBe(true);
    }
  });

  it('a hole is not the place, whichever way its ring is wound', () => {
    const outer = rect(10, 10, 90, 90);
    const hole = rect(30, 30, 70, 70);
    for (const area of [[outer, hole], [outer, [...hole].reverse()]] as Outline[]) {
      expect(inArea(50, 50, area)).toBe(false);
      expect(inArea(20, 50, area)).toBe(true);
      expect(inArea(95, 50, area)).toBe(false);
      // A ring on the place's ground just above the hole: the moved name never has its middle in the hole.
      const [spot] = placeNames([name(50, 25, area)], [{ x: 50, y: 25 }], 'Barguna District');
      expect(spot).not.toBeNull();
      for (const w of MAP_WIDTHS) {
        const m = middle(spot!, w);
        expect(inArea(m.x, m.y, area)).toBe(true);
      }
    }
  });

  it('holds at every width: 3,000 random places and rings, a moved name never has its middle off its place or most of it on the other', () => {
    const next = random(25122026);
    let shown = 0;
    let moved = 0;
    for (let i = 0; i < 3000; i++) {
      // a random box, an L made by cutting a corner off it, or two boxes
      const [l, t] = [5 + next() * 50, 5 + next() * 50];
      const [r, b] = [l + 8 + next() * 40, t + 8 + next() * 40];
      const area: Outline =
        i % 3 === 0
          ? [rect(l, t, r, b)]
          : i % 3 === 1
            ? [
                [
                  [l, t],
                  [(l + r) / 2, t],
                  [(l + r) / 2, (t + b) / 2],
                  [r, (t + b) / 2],
                  [r, b],
                  [l, b],
                ],
              ]
            : [rect(l, t, r, b), rect(Math.min(l + 30, 90), Math.min(b + 5, 90), Math.min(r + 30, 99), Math.min(b + 25, 99))];
      const own = { x: l + (r - l) / 4, y: (t + b) / 2 };
      const ring = i % 2 ? { x: own.x + (next() - 0.5) * 10, y: own.y + (next() - 0.5) * 10 } : { x: 7 + next() * 86, y: 7 + next() * 86 };
      // a second shaded place along its right side
      const other: Outline = [rect(r, t, Math.min(r + 30, 99), b)];
      const [spot] = placeNames([{ name: NAMES[i % NAMES.length], ...own, area }], [ring], 'Barguna District', [area, other]);
      if (!spot) continue;
      shown++;
      const kept = spot.x === own.x && spot.y === own.y && spot.dy === 0;
      if (!kept) moved++;
      for (const w of MAP_WIDTHS) {
        const box = nameRect(spot, w);
        const c = ringRect(ring, w);
        const clash = box.left < c.right && c.left < box.right && box.top < c.bottom && c.top < box.bottom;
        const on = nameOnAreas(box, w, area, [other]);
        if (clash || (!kept && (!on.middle || on.other > on.own))) throw new Error(`map ${i} at ${w}px: ${JSON.stringify({ area, ring, spot })}`);
      }
    }
    expect(shown).toBeGreaterThan(1000);
    expect(moved).toBeGreaterThan(300);
  }, 30_000); // three seconds of work alone, more on a busy machine
});

describe('the outline of a shaded place', () => {
  it('reads the path the SVG draws, in percent of the picture', () => {
    expect(outlineOf('M64 40l64 0 0 40-64 0z', 640, 400)).toEqual([
      [
        [10, 10],
        [20, 10],
        [20, 20],
        [10, 20],
      ],
    ]);
    // two parts, one with a hole: three rings
    expect(outlineOf('M0 0l100 0 0 100-100 0zM20 20l10 0 0 10-10 0zM300 300l10 0 0 10z', 640, 400)).toHaveLength(3);
  });

  it('matches pathOf: a point inside the place is inside its outline, one outside is not', () => {
    // An invented place with a hole, drawn as the work page draws it.
    const place = {
      type: 'MultiPolygon' as const,
      coordinates: [
        [
          [
            [90, 23],
            [90.4, 23],
            [90.4, 23.4],
            [90, 23.4],
            [90, 23],
          ],
          [
            [90.1, 23.1],
            [90.1, 23.3],
            [90.3, 23.3],
            [90.3, 23.1],
            [90.1, 23.1],
          ],
        ],
        [
          [
            [90.6, 23],
            [90.8, 23],
            [90.8, 23.2],
            [90.6, 23.2],
            [90.6, 23],
          ],
        ],
      ],
    };
    const proj = fitProjection({ west: 89.9, south: 22.9, east: 90.9, north: 23.5 }, 640, 400, 0.07);
    const area = outlineOf(pathOf(place, proj, 0.5), 640, 400);
    const at = (lon: number, lat: number) => {
      const [x, y] = proj.project([lon, lat]);
      return inArea((x / 640) * 100, (y / 400) * 100, area);
    };
    expect(area).toHaveLength(3);
    expect(at(90.05, 23.2)).toBe(true);
    expect(at(90.2, 23.2)).toBe(false); // the hole
    expect(at(90.7, 23.1)).toBe(true); // the second part
    expect(at(90.5, 23.1)).toBe(false); // between the parts
  });

  it('gives no outline for anything it does not know, so the name is left out', () => {
    expect(outlineOf('M0 0L10 0 10 10z', 640, 400)).toEqual([]);
    expect(outlineOf('M0 0l10 0 0 10', 640, 400)).toEqual([]);
    expect(outlineOf('', 640, 400)).toEqual([]);
    // A name the ring is in the way of has no area to move on; one the ring is not in the way of stays.
    expect(placeNames([{ name: 'Amtali', x: 50, y: 50, area: [] }], [{ x: 50, y: 50 }], 'Barguna District')).toEqual([null]);
    expect(placeNames([{ name: 'Amtali', x: 50, y: 50, area: [] }], [{ x: 20, y: 30 }], 'Barguna District')[0]).toMatchObject({ x: 50, y: 50, dy: 0 });
  });
});

describe('the 1 km disc', () => {
  /** What a browser makes of discWidth() in a picture `w` pixels wide. */
  const drawn = (css: string, w: number) => {
    const m = /^min\(([\d.]+)%, max\(0px, \(([\d.]+)% - 18px\) \* 9999\)\)$/.exec(css)!;
    return Math.min((Number(m[1]) / 100) * w, Math.max(0, ((Number(m[2]) / 100) * w - 18) * 9999));
  };
  it('is drawn only where it is larger than the ring, and then at its true size', () => {
    // 15.5 units of 640: a union's map; on the phone 15.8 px across, less than the ring
    expect(drawn(discWidth(15.5, 640), 326)).toBe(0);
    expect(drawn(discWidth(15.5, 640), 640)).toBeCloseTo(31, 1);
    for (let r = 2; r < 60; r += 1.7) {
      for (const w of MAP_WIDTHS) {
        const real = (2 * r * w) / 640;
        if (Math.abs(real - 18) < 0.05) continue;
        expect(drawn(discWidth(r, 640), w)).toBeCloseTo(real > 18 ? real : 0, 1);
      }
    }
  });
});
