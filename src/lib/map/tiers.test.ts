import { describe, expect, it } from 'vitest';
import { bboxesIntersect, frameMaxZoom, growBBox, outlineColumn, simplifyTolerance, tileBBox, validTile, zoomTier, ZOOM_TIER_PLACES } from './tiers';

describe('zoomTier', () => {
  it('goes country → divisions → districts → upazilas → unions as the map zooms in', () => {
    expect(zoomTier(5)).toBe('division');
    expect(zoomTier(5.3)).toBe('division'); // a phone's whole-country view
    expect(zoomTier(5.99)).toBe('division');
    expect(zoomTier(6)).toBe('district');
    expect(zoomTier(6.6)).toBe('district'); // a desktop's whole-country view
    expect(zoomTier(7)).toBe('upazila');
    expect(zoomTier(9.9)).toBe('upazila');
    expect(zoomTier(10)).toBe('union');
    expect(zoomTier(16)).toBe('union');
  });

  it('decides on the whole zoom, as MapLibre picks 512px tiles', () => {
    for (let z = 5; z <= 14; z += 0.25) expect(zoomTier(z)).toBe(zoomTier(Math.floor(z)));
  });

  it('keeps city corporations at union zoom: their wards are not places', () => {
    expect(ZOOM_TIER_PLACES.union).toContain('city_corporation');
    expect(ZOOM_TIER_PLACES.upazila).toEqual(['upazila', 'city_corporation']);
  });
});

describe('outlineColumn', () => {
  it('uses the pre-simplified outlines at low zoom and the full one close up', () => {
    expect(outlineColumn(5)).toBe('geom_z6');
    expect(outlineColumn(6)).toBe('geom_z6');
    expect(outlineColumn(7)).toBe('geom_z6');
    expect(outlineColumn(8)).toBe('geom_z9');
    expect(outlineColumn(10)).toBe('geom_z9');
    expect(outlineColumn(11)).toBe('geom');
  });

  it('simplifies a tile to about half a pixel at the largest zoom it is drawn at', () => {
    expect(simplifyTolerance(7)).toBe(0);
    for (let z = 8; z <= 14; z++) {
      // Degrees per pixel at zoom z + 1 with 512px tiles.
      const pixel = 360 / (512 * 2 ** (z + 1));
      expect(simplifyTolerance(z) / pixel).toBeGreaterThan(0.4);
      expect(simplifyTolerance(z) / pixel).toBeLessThan(0.7);
    }
  });
});

describe('tile geometry', () => {
  it('knows which tile addresses exist', () => {
    expect(validTile(0, 0, 0)).toBe(true);
    expect(validTile(5, 31, 31)).toBe(true);
    expect(validTile(5, 32, 0)).toBe(false);
    expect(validTile(5, -1, 0)).toBe(false);
    expect(validTile(2.5, 0, 0)).toBe(false);
    expect(validTile(23, 0, 0)).toBe(false);
  });

  it('gives the longitude/latitude box of a tile', () => {
    const [w, s, e, n] = tileBBox(0, 0, 0);
    expect(w).toBe(-180);
    expect(e).toBe(180);
    expect(n).toBeCloseTo(85.0511, 3);
    expect(s).toBeCloseTo(-85.0511, 3);
    // Dhaka is in tile 10/769/442.
    const [w10, s10, e10, n10] = tileBBox(10, 769, 442);
    expect(90.4).toBeGreaterThan(w10);
    expect(90.4).toBeLessThan(e10);
    expect(23.8).toBeGreaterThan(s10);
    expect(23.8).toBeLessThan(n10);
  });

  it('grows and intersects boxes', () => {
    expect(growBBox([0, 0, 10, 10], 0.1)).toEqual([-1, -1, 11, 11]);
    expect(bboxesIntersect([0, 0, 1, 1], [1, 1, 2, 2])).toBe(true);
    expect(bboxesIntersect([0, 0, 1, 1], [1.1, 0, 2, 1])).toBe(false);
  });
});

// Review round 2 (9 Dec 2026): a desktop framed a chosen upazila at zoom 10.9 (its unions), where
// its own works - most known only as "somewhere in this upazila" - count in no union.
describe('frameMaxZoom', () => {
  it('keeps an upazila inside its own tier, others up to 12.5', () => {
    expect(zoomTier(frameMaxZoom('upazila'))).toBe('upazila');
    expect(frameMaxZoom('union')).toBe(12.5);
    expect(frameMaxZoom(undefined)).toBe(12.5);
  });
});
