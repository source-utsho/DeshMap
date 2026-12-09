import { describe, expect, it } from 'vitest';
import { boundsOf, fitProjection, MAP_BOX, parseGeometry, pathOf, pointsOf, simplify, toPercent, type Position } from './minimap';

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

describe('pathOf', () => {
  it('draws polygons closed and lines open, with one decimal', () => {
    const proj = fitProjection({ west: 90, south: 23, east: 91, north: 24 });
    const d = pathOf(square, proj);
    expect(d).toMatch(/^M[\d.]+ [\d.]+(L[\d.]+ [\d.]+){3,4}Z$/);
    const line = pathOf({ type: 'LineString', coordinates: [[90, 23], [91, 24]] }, proj);
    expect(line).toMatch(/^M[\d.]+ [\d.]+L[\d.]+ [\d.]+$/);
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
