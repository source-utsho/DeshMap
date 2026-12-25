import { describe, expect, it } from 'vitest';
import { discWidth, MAP_WIDTHS, NAME_HALF_HEIGHT, nameRect, nameStyle, nameWidth, placeNames, ringRect } from './minimap-label';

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
    for (let i = 0; i < 6000; i++) {
      const name = { name: NAMES[i % NAMES.length], x: inRange(next), y: inRange(next) };
      // two rings on every third map; on every second the first is close to the name
      const close = i % 2 ? { x: name.x + (next() - 0.5) * 20, y: name.y + (next() - 0.5) * 16 } : { x: inRange(next), y: inRange(next) };
      const rings = i % 3 ? [close] : [close, { x: inRange(next), y: inRange(next) }];
      const [spot] = placeNames([name], rings, 'Barguna District');
      if (!spot) throw new Error(`no room on map ${i}`);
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
  });

  it('a name no ring touches stays at its own spot', () => {
    expect(placeNames([{ name: 'Amtali', x: 50, y: 50 }], [{ x: 20, y: 30 }], 'Barguna District')).toEqual([{ x: 50, y: 50, dy: 0, half: Math.ceil(nameWidth('Amtali') / 2) }]);
  });

  it('a name under a ring goes just above or below it', () => {
    const [spot] = placeNames([{ name: 'Amtali', x: 50, y: 50 }], [{ x: 50, y: 49 }], 'Barguna District');
    expect(spot).toMatchObject({ x: 50, y: 49, dy: 9 + 2 + NAME_HALF_HEIGHT });
    expect(nameStyle(spot!).top).toBe('calc(49% + 22px)');
  });

  it('two names do not land on each other', () => {
    const spots = placeNames([{ name: 'Amtali', x: 50, y: 50 }, { name: 'Taltali', x: 50, y: 54 }], [{ x: 50, y: 52 }], 'Barguna District');
    for (const w of MAP_WIDTHS) {
      const [a, b] = spots.map((s) => nameRect(s!, w));
      expect(a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left).toBe(true);
    }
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
