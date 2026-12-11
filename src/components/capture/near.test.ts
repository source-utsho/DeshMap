import { describe, expect, it } from 'vitest';
import { candidatesNear, findItPlaceIds, siteToAsk, tileOf, tilesAround, type NearWork } from './near';

describe('tiles', () => {
  it('finds the zoom-12 tile of a point (Dhaka)', () => {
    // 90.4125, 23.8103: x = floor((270.4125/360)·4096) = 3076; y = floor((1 − ln(tan φ + sec φ)/π)/2 · 4096) = 1768
    expect(tileOf([90.4125, 23.8103], 12)).toEqual([3076, 1768]);
  });
  it('adds the neighbour tiles only near an edge', () => {
    expect(tilesAround([90.4125, 23.8103])).toHaveLength(1);
    // the tile's west edge is at lng = 3076/4096·360 − 180 = 90.3516…; 100 m east of it
    expect(tilesAround([90.3525, 23.8103]).map((t) => t.join('/')).sort()).toEqual(['3075/1768', '3076/1768']);
  });
});

const work = (rid: string, stage: string, sites: NearWork['sites']): NearWork => ({ rid, headlineBn: rid, headlineEn: rid, stage, workType: 'road', sites });

describe('candidates', () => {
  const here: [number, number] = [90.4, 23.8];
  const works = [
    work('far', 'under_way', [{ key: 'typed:1:1', pin: [90.4, 23.81] }]),
    work('mid', 'under_way', [{ key: 'typed:2:2', pin: [90.4, 23.802] }]),
    work('road', 'under_way', [{ key: 'road:1', line: [[[90.39, 23.8005], [90.41, 23.8005]]] }]),
    work('tender', 'tender_open', [{ key: 'typed:3:3', pin: [90.4, 23.80202] }]),
  ];
  it('lists sites within 300 m, nearest first, an open tender first at the same distance', () => {
    const list = candidatesNear(here, works);
    expect(list.map((c) => c.work.rid)).toEqual(['road', 'tender', 'mid']);
    expect(Math.round(list[0].distanceM)).toBe(55);
  });
  it('asks about the site nearest the phone, or the first one without a position', () => {
    const sites = [
      { key: 'a', pin: [90.5, 23.8] as [number, number] },
      { key: 'b', pin: [90.4, 23.8] as [number, number] },
    ];
    expect(siteToAsk(sites, { lng: 90.4, lat: 23.8, accuracy: 10 })?.key).toBe('b');
    expect(siteToAsk(sites, null)?.key).toBe('a');
    expect(siteToAsk([], null)).toBeNull();
  });
});

describe('Find it places', () => {
  const at: [number, number] = [90.4, 23.8];
  const places = [
    { id: 'UN-here', bbox: [90.39, 23.79, 90.41, 23.81] as [number, number, number, number], unknown: 3 },
    { id: 'UN-east', bbox: [90.411, 23.79, 90.43, 23.81] as [number, number, number, number], unknown: 2 },
    { id: 'UN-none', bbox: [90.38, 23.79, 90.389, 23.81] as [number, number, number, number], unknown: 0 },
    { id: 'UN-far', bbox: [90.5, 23.79, 90.52, 23.81] as [number, number, number, number], unknown: 9 },
    { id: 'UN-north', bbox: [90.39, 23.815, 90.41, 23.83] as [number, number, number, number], unknown: 1 },
  ];
  it('puts the current place first, then the nearest with works to find, within 3 km', () => {
    expect(findItPlaceIds(at, 'UN-here', places)).toEqual(['UN-here', 'UN-east', 'UN-north']);
    expect(findItPlaceIds(at, 'UN-here', places, 2)).toEqual(['UN-here', 'UN-east']);
    expect(findItPlaceIds(at, null, places)).toEqual(['UN-here', 'UN-east', 'UN-north']);
  });
});
