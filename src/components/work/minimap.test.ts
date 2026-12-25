import { describe, expect, it } from 'vitest';
import type { PlaceRef } from '@/lib/data/types';
import { translator } from '@/lib/i18n/messages';
import { boundsOf, discRadius, fitProjection, holdPoints, MAP_BOX, markAt, mapCaption, parseGeometry, pathOf, pointsOf, printedDistrict, projectPlaceSource, ringAt, simplify, toPercent, unplacedReason, unplacedSentence, writtenLocation, type Position } from './minimap';

const square = { type: 'Polygon' as const, coordinates: [[[90, 23], [91, 23], [91, 24], [90, 24], [90, 23]]] };

describe('boundsOf', () => {
  it('covers every geometry given, skipping nulls', () => {
    expect(boundsOf([square, null, { type: 'Point', coordinates: [92, 22.5] }])).toEqual({ west: 90, south: 22.5, east: 92, north: 24 });
    expect(boundsOf([null])).toBeNull();
  });
});

describe('fitProjection', () => {
  it('keeps the shape inside the padded box, centred, north up', () => {
    const proj = fitProjection({ west: 90, south: 23, east: 91, north: 24 }, 640, 400, 0.1);
    const [x0, y0] = proj.project([90, 24]); // north-west
    const [x1, y1] = proj.project([91, 23]); // south-east
    expect(y0).toBeCloseTo(40); // the box is wider than the shape, so height decides: 10% pad
    expect(y1).toBeCloseTo(360);
    expect(x0).toBeLessThan(x1);
    expect((x0 + x1) / 2).toBeCloseTo(320);
    // A degree of longitude is shorter than a degree of latitude at 23.5°N.
    expect((x1 - x0) / (y1 - y0)).toBeCloseTo(Math.cos((23.5 * Math.PI) / 180), 5);
  });

  it('gives a single point a sensible span instead of infinite zoom', () => {
    const proj = fitProjection({ west: 90.4, south: 23.8, east: 90.4, north: 23.8 });
    const [x, y] = proj.project([90.4, 23.8]);
    expect(x).toBeCloseTo(MAP_BOX.width / 2);
    expect(y).toBeCloseTo(MAP_BOX.height / 2);
    expect(Number.isFinite(proj.project([90.41, 23.81])[0])).toBe(true);
  });
});

describe('simplify', () => {
  it('drops points that do not change the line by more than the tolerance', () => {
    const line: Position[] = [
      [0, 0],
      [1, 0.1],
      [2, -0.1],
      [3, 0],
      [3, 5],
    ];
    expect(simplify(line, 0.5)).toEqual([
      [0, 0],
      [3, 0],
      [3, 5],
    ]);
    expect(simplify(line, 0.01)).toHaveLength(5);
  });
});

/** The absolute points of "M x y l dx dy dx dy … [z]" paths, one list per subpath. */
function decode(d: string): Position[][] {
  return d
    .split('M')
    .filter(Boolean)
    .map((sub) => {
      const [start, rest = ''] = sub.replace(/z$/, '').split('l');
      const nums = (s: string) => (s.match(/-?\d+/g) ?? []).map(Number);
      const [x0, y0] = nums(start);
      const pts: Position[] = [[x0, y0]];
      const steps = nums(rest);
      for (let i = 0; i < steps.length; i += 2) {
        const [px, py] = pts[pts.length - 1];
        pts.push([px + steps[i], py + steps[i + 1]]);
      }
      return pts;
    });
}

describe('pathOf', () => {
  it('draws polygons closed and lines open, in whole units and relative steps', () => {
    const proj = fitProjection({ west: 90, south: 23, east: 91, north: 24 });
    const d = pathOf(square, proj);
    expect(d).toMatch(/^M\d+ \d+l[-\d ]+z$/);
    // Decoded, the corners are where the projection puts them, to within half a unit.
    const [ring] = decode(d);
    for (const corner of [[90, 23], [91, 23], [91, 24], [90, 24]] as Position[]) {
      const [x, y] = proj.project(corner);
      expect(ring.some(([px, py]) => Math.abs(px - x) <= 0.5 && Math.abs(py - y) <= 0.5)).toBe(true);
    }
    const line = pathOf({ type: 'LineString', coordinates: [[90, 23], [91, 24]] }, proj);
    expect(line).toMatch(/^M\d+ \d+l-?\d+-?\s?-?\d+$/);
    expect(decode(line)[0]).toHaveLength(2);
    expect(pathOf({ type: 'MultiLineString', coordinates: [[[90, 23], [91, 24]], [[90, 24], [91, 23]]] }, proj).match(/M/g)).toHaveLength(2);
    expect(pathOf({ type: 'Point', coordinates: [90, 23] }, proj)).toBe('');
    expect(pathOf(null, proj)).toBe('');
  });

  it('leaves out a ring too small to see', () => {
    const proj = fitProjection({ west: 80, south: 15, east: 100, north: 30 });
    const tiny = { type: 'Polygon' as const, coordinates: [[[90, 23], [90.0001, 23], [90.0001, 23.0001], [90, 23]]] };
    expect(pathOf(tiny, proj)).toBe('');
  });
});

describe('pins and labels', () => {
  it('projects points and places HTML by percentage of the box', () => {
    const proj = fitProjection({ west: 90, south: 23, east: 91, north: 24 });
    const [p] = pointsOf({ type: 'Point', coordinates: [90.5, 23.5] }, proj);
    expect(toPercent(p, proj)).toEqual({ left: '50%', top: '50%' });
    expect(pointsOf({ type: 'LineString', coordinates: [[90, 23], [91, 24]] }, proj)).toEqual([]);
  });

  it('reads GeoJSON text and refuses garbage', () => {
    expect(parseGeometry('{"type":"Point","coordinates":[1,2]}')).toEqual({ type: 'Point', coordinates: [1, 2] });
    expect(parseGeometry('not json')).toBeNull();
    expect(parseGeometry(null)).toBeNull();
  });
});

describe('writtenLocation', () => {
  it('is the award page’s work location, else a lot’s location, else nothing', () => {
    expect(writtenLocation([{ kind: 'contract', detail: { work_location: ' Motijheel  Thana Dhaka ' } }])).toBe('Motijheel Thana Dhaka');
    expect(writtenLocation([{ kind: 'tender', detail: { lot: { location: 'any upazila under project area' } } }])).toBe('any upazila under project area');
    expect(writtenLocation([{ kind: 'contract', detail: { work_location: 'N/A' } }, { kind: 'plan', detail: {} }])).toBeNull();
    expect(writtenLocation([])).toBeNull();
  });
});

// Review round 8: a new tender not read yet, a project naming only a region, and the places of a
// development project (its printed district, or the places its title names) are said as such.
describe('unplacedReason', () => {
  it('names a new work not read yet and a project of a wider area; nothing for a placed work', () => {
    expect(unplacedReason([{ precision: 6, evidence: 'no_location_yet' }])).toBe('not_read_yet');
    expect(unplacedReason([{ precision: 6, evidence: 'project_wider_area' }])).toBe('wider_area');
    expect(unplacedReason([{ precision: 6, evidence: 'not_stated' }])).toBeNull();
    expect(unplacedReason([{ precision: 4, evidence: 'title_upazila' }, { precision: 6, evidence: 'no_location_yet' }])).toBeNull();
  });
});

describe('printedDistrict', () => {
  it('is the project record\'s district as printed, not "National"', () => {
    expect(printedDistrict([{ kind: 'project', detail: { district_as_printed: 'Chattogram' } }])).toBe('Chattogram');
    expect(printedDistrict([{ kind: 'project', detail: { district_as_printed: 'National' } }])).toBeNull();
    expect(printedDistrict([{ kind: 'contract', detail: { district_as_printed: 'Dhaka' } }])).toBeNull();
  });
});

describe('projectPlaceSource', () => {
  it('is "printed" for the record\'s one district, "title" for the places its title names', () => {
    expect(projectPlaceSource([{ precision: 5, evidence: 'project_district' }])).toBe('printed');
    expect(projectPlaceSource([{ precision: 5, evidence: 'project_hill_tracts' }, { precision: 5, evidence: 'project_hill_tracts' }])).toBe('title');
    expect(projectPlaceSource([{ precision: 5, evidence: 'project_title_district' }, { precision: 6, evidence: 'not_stated' }])).toBe('title');
    expect(projectPlaceSource([{ precision: 4, evidence: 'text_upazila' }])).toBeNull();
    expect(projectPlaceSource([{ precision: 1, evidence: 'gps' }, { precision: 5, evidence: 'project_district' }])).toBeNull();
  });
});

describe('mapCaption and unplacedSentence (moved from MiniMap.tsx; the story uses them too)', () => {
  const en = translator('en');
  const a: PlaceRef = { placeId: 'U-1', tier: 'upazila', nameBn: 'কাপাসিয়া', nameEn: 'Kapasia', slug: 'kapasia' };
  const b: PlaceRef = { placeId: 'U-2', tier: 'upazila', nameBn: 'শ্রীপুর', nameEn: 'Sreepur', slug: 'sreepur' };
  it('says how exact the drawing is', () => {
    expect(mapCaption({ precision: 1, frame: a, places: [a] }, 'en', en)).toBe(en('work.map.caption.pin', { place: 'Kapasia Upazila' }));
    expect(mapCaption({ precision: 1, frame: a, places: [a] }, 'en', en, { citizenPin: true })).toBe(en('work.map.caption.pinCitizen', { place: 'Kapasia Upazila' }));
    expect(mapCaption({ precision: 2, frame: a, places: [a] }, 'en', en)).toBe(en('work.map.caption.line', { place: 'Kapasia Upazila' }));
    expect(mapCaption({ precision: 4, frame: a, places: [a, b] }, 'en', en)).toContain('Kapasia Upazila, Sreepur Upazila');
    expect(mapCaption({ precision: 4, frame: a, places: [] }, 'en', en)).toContain('Kapasia');
    expect(mapCaption({ precision: 5, frame: a, places: [a] }, 'en', en, { placeSource: 'printed' })).toBe(en('work.map.caption.project', { place: 'Kapasia Upazila' }));
    expect(mapCaption({ precision: 4, frame: a, places: [a] }, 'en', en, { purchase: true })).toContain('Kapasia');
  });
  it('says why nothing is drawn', () => {
    expect(unplacedSentence({ purchase: true }, 'en', en)).toBe(en('work.map.purchase.unplaced'));
    expect(unplacedSentence({}, 'en', en)).toBe(en('work.map.unplaced.none'));
    expect(unplacedSentence({ officeDistrict: a }, 'en', en)).toContain('Kapasia');
    expect(unplacedSentence({ unplacedReason: 'wider_area', officeDistrict: a }, 'en', en)).toBe(`${en('work.map.unplaced.wider')} ${en('work.map.unplaced.officeIn', { place: 'Kapasia Upazila' })}`);
  });
});

describe('markAt (the place hint’s marker)', () => {
  const fit = { bounds: { west: 90, south: 23, east: 90.2, north: 23.2 }, width: 640, height: 400 };
  it('puts a point inside the frame at its place, in percent', () => {
    const at = markAt(fit, [90.1, 23.1]);
    expect(at).toEqual({ left: '50%', top: '50%' });
  });
  it('leaves out a point outside the box, never squeezing it onto the edge', () => {
    expect(markAt(fit, [91, 23.1])).toBeNull();
    expect(markAt(fit, null)).toBeNull();
    expect(markAt(undefined, [90.1, 23.1])).toBeNull();
  });
});

describe('the "about here" ring and its disc', () => {
  const bounds = { west: 90, south: 23, east: 90.2, north: 23.2 };
  const fit = { bounds, width: 640, height: 400 };
  it('the disc is 1 km on the ground, north to south and west to east', () => {
    const proj = fitProjection(bounds, 640, 400, 0.07);
    const r = discRadius(proj, 1000);
    const [x, y] = proj.project([90.1, 23.1]);
    // 1 km is 0.008993 degrees of latitude, and more degrees of longitude by 1 / cos(latitude)
    expect(y - proj.project([90.1, 23.1 + 0.008993])[1]).toBeCloseTo(r, 2);
    expect(proj.project([90.1 + 0.008993 / Math.cos((23.1 * Math.PI) / 180), 23.1])[0] - x).toBeCloseTo(r, 2);
    expect(discRadius(proj, 2000)).toBeCloseTo(2 * r);
    // a wider map draws the same kilometre smaller
    expect(discRadius(fitProjection({ west: 89, south: 22, east: 91, north: 24 }, 640, 400, 0.07), 1000)).toBeLessThan(r / 9);
  });
  it('sits at the point itself, and is left out when the point is outside the box', () => {
    expect(ringAt(fit, [90.1, 23.1], 1000)).toEqual({ left: '50%', top: '50%', disc: { x: 320, y: 200, r: 15.5 } });
    expect(ringAt(fit, [91, 23.1], 1000)).toBeNull();
    expect(ringAt(undefined, [90.1, 23.1], 1000)).toBeNull();
  });
  it('the frame grows to hold a point outside it, and only then', () => {
    expect(holdPoints(bounds, [[90.1, 23.1]])).toBe(bounds);
    expect(holdPoints(bounds, [])).toBe(bounds);
    const grown = holdPoints(bounds, [[90.21, 23.1], [90.1, 22.98]]);
    expect(grown).toEqual({ west: 90, south: 22.98, east: 90.21, north: 23.2 });
    expect(ringAt({ ...fit, bounds: grown }, [90.21, 23.1], 1000)).not.toBeNull();
  });
});
