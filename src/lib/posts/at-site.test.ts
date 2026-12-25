// "Taken at the work's site" (network step 3, C13). Every point is made up.

import { describe, expect, it } from 'vitest';
import type { WorkPlace } from '../data/works';
import type { GeoJsonGeometry } from '../data/types';
import type { Precision } from '../i18n/glossary';
import { takenAtSite } from './at-site';

const LAT = 23.5;
const LNG = 90.25;
const METRES_PER_DEGREE = 111_195; // of latitude, on the sphere distanceMeters uses
/** A position `m` metres north of the made-up site. */
const north = (m: number, accuracy = 100) => ({ lat: LAT + m / METRES_PER_DEGREE, lng: LNG, accuracy });

const pin: GeoJsonGeometry = { type: 'Point', coordinates: [LNG, LAT] };
const place = (precision: Precision, geometry: GeoJsonGeometry | null, more: Partial<WorkPlace> = {}): WorkPlace => ({
  seq: 1,
  precision,
  place: null,
  geometry,
  roadCode: null,
  evidence: null,
  confidence: null,
  source: null,
  recordId: null,
  differsFromOffice: null,
  ...more,
});

describe('takenAtSite', () => {
  it('is within 300 m of a pin', () => {
    expect(takenAtSite(north(299), [place(1, pin)])).toBe(true);
    expect(takenAtSite(north(301), [place(1, pin)])).toBe(false);
  });

  it('needs a position good to 100 m', () => {
    expect(takenAtSite(north(50, 100), [place(1, pin)])).toBe(true);
    expect(takenAtSite(north(50, 101), [place(1, pin)])).toBe(false);
    expect(takenAtSite(north(50, NaN), [place(1, pin)])).toBe(false);
  });

  it('measures a line to the line, not to its ends', () => {
    // About 20 km from west to east, the site's point in its middle.
    const path = [[LNG - 0.1, LAT], [LNG + 0.1, LAT]];
    for (const line of [{ type: 'LineString', coordinates: path }, { type: 'MultiLineString', coordinates: [[[91, 24], [91.01, 24]], path] }] as GeoJsonGeometry[]) {
      expect(takenAtSite(north(299), [place(2, line)]), line.type).toBe(true);
      expect(takenAtSite(north(303), [place(2, line)]), line.type).toBe(false);
    }
  });

  it('takes any one of several sites', () => {
    const far = place(1, { type: 'Point', coordinates: [91, 24] });
    expect(takenAtSite(north(10), [far, place(6, null), place(1, pin)])).toBe(true);
    expect(takenAtSite(north(10), [far])).toBe(false);
  });

  it('never takes a shaded place, even if it came with a shape', () => {
    for (const p of [3, 4, 5, 6] as Precision[]) expect(takenAtSite(north(0), [place(p, pin)]), `P${p}`).toBe(false);
  });

  it('takes the site itself: not an office, not a delivery address', () => {
    for (const role of ['office', 'delivery']) expect(takenAtSite(north(0), [place(1, pin, { role })]), role).toBe(false);
    for (const role of ['site', null, undefined]) expect(takenAtSite(north(0), [place(1, pin, { role })]), String(role)).toBe(true);
  });

  it('is false for a work with nothing drawn', () => {
    expect(takenAtSite(north(0), [])).toBe(false);
    expect(takenAtSite(north(0), [place(1, null), place(2, null)])).toBe(false);
    for (const geometry of [{ type: 'Point' }, { type: 'LineString', coordinates: [] }, { type: 'MultiLineString', coordinates: [] }, { type: 'MultiLineString', coordinates: [[]] }] as GeoJsonGeometry[]) {
      expect(takenAtSite(north(0), [place(1, geometry)]), JSON.stringify(geometry)).toBe(false);
    }
  });
});
