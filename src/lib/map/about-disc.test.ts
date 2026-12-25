import { describe, expect, it } from 'vitest';
import { DISC_M } from '../loc/about';
import { aboutDisc, addNewPoints } from './about-disc';
import type { LngLat } from './config';

/** Metres between two points on the ground (haversine, the mean radius). */
function metres([lon1, lat1]: LngLat, [lon2, lat2]: LngLat): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.sqrt(h));
}

describe('the 1 km disc', () => {
  it('is a closed ring 1,000 m from its marker all round, in the north and the south of the country', () => {
    for (const at of [[90, 26.5], [92, 20.8]] as LngLat[]) {
      const disc = aboutDisc(at, 'under_way');
      const ring = (disc.geometry as { coordinates: LngLat[][] }).coordinates[0];
      expect(ring[0]).toEqual(ring[ring.length - 1]);
      expect(ring.length).toBeGreaterThan(60);
      for (const p of ring) expect(Math.abs(metres(at, p) - DISC_M)).toBeLessThan(5);
      expect(disc.properties).toEqual({ st: 'under_way' });
    }
  });
});

describe('addNewPoints', () => {
  it('takes a marker once, though neighbouring tiles and zooms each give it a little apart, and keeps a second part', () => {
    const known: { at: LngLat; stage: string }[] = [];
    const a: LngLat = [90, 24];
    const b: LngLat = [90.01, 24];
    expect(addNewPoints(known, [{ at: a, stage: 'planned' }, { at: [90.00002, 24.00001], stage: 'planned' }])).toBe(true);
    expect(known).toHaveLength(1);
    expect(addNewPoints(known, [{ at: a, stage: 'planned' }])).toBe(false);
    expect(addNewPoints(known, [{ at: b, stage: 'planned' }])).toBe(true);
    expect(known.map((k) => k.at)).toEqual([a, b]);
  });
});
