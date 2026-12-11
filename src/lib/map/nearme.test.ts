import { describe, expect, it } from 'vitest';
import { contains, decodePlace, decodeRing, distanceTo, encodeRing, GEO_FORMAT, quantise, type GeoFileJson, type GeoPlaceJson } from './geo-codec';
import { NearMeLookup } from './nearme';

/** A square place from (w, s) of `size` degrees, with optional holes. */
function square(id: string, t: string, p: string | null, w: number, s: number, size: number, holes: [number, number, number][] = []): GeoPlaceJson {
  const ring = (x: number, y: number, d: number): [number, number][] => [
    [x, y],
    [x + d, y],
    [x + d, y + d],
    [x, y + d],
    [x, y],
  ];
  return {
    id,
    t,
    p,
    bn: `${id}-bn`,
    en: `${id}-en`,
    b: [w, s, w + size, s + size],
    g: [encodeRing(ring(w, s, size)), ...holes.map(([x, y, d]) => encodeRing(ring(x, y, d)))],
  };
}

describe('geo codec', () => {
  it('round-trips a ring through small delta-encoded integers', () => {
    const ring: [number, number][] = [
      [90.1234, 23.5678],
      [90.1301, 23.5678],
      [90.1301, 23.5701],
      [90.1234, 23.5678],
    ];
    const encoded = encodeRing(ring);
    // First point absolute, then steps; the closing point is left out.
    expect(encoded).toEqual([...quantise([90.1234, 23.5678]), 67, 0, 0, 23]);
    expect(Array.from(decodeRing(encoded))).toEqual([21234, 30678, 21301, 30678, 21301, 30701]);
  });

  it('drops repeated points', () => {
    expect(
      encodeRing([
        [90, 23],
        [90, 23],
        [90.001, 23],
        [90.001, 23.001],
      ]),
    ).toEqual([20000, 25000, 10, 0, 0, 10]);
  });

  it('knows inside from outside, holes and second parts included', () => {
    const place = decodePlace(square('U-1', 'upazila', 'D-1', 90, 23, 0.1, [[90.04, 23.04, 0.02]]));
    expect(contains(place, [90.01, 23.01])).toBe(true);
    expect(contains(place, [90.05, 23.05])).toBe(false); // in the hole
    expect(contains(place, [90.2, 23.05])).toBe(false);
    const twoParts = decodePlace({ ...square('U-2', 'upazila', 'D-1', 90, 23, 0.1), g: [...square('a', '', null, 90, 23, 0.1).g!, ...square('b', '', null, 91, 23, 0.1).g!], b: null });
    expect(contains(twoParts, [91.05, 23.05])).toBe(true);
  });

  it('measures the distance to the nearest edge in metres', () => {
    const place = decodePlace(square('U-1', 'upazila', 'D-1', 90, 23, 0.1));
    expect(distanceTo(place, [90.05, 23.05])).toBe(0);
    // 0.01° of latitude is about 1.1 km.
    expect(distanceTo(place, [90.05, 23.11])).toBeGreaterThan(1050);
    expect(distanceTo(place, [90.05, 23.11])).toBeLessThan(1180);
    // 0.01° of longitude at 23° N is about 1.02 km.
    expect(distanceTo(place, [90.11, 23.05])).toBeGreaterThan(980);
    expect(distanceTo(place, [90.11, 23.05])).toBeLessThan(1060);
  });
});

/** Two districts side by side; the first holds two upazilas, each with a union, the second one upazila. */
function files(): Record<string, GeoFileJson> {
  return {
    'districts.json': { v: GEO_FORMAT, places: [square('D-1', 'district', 'DV-1', 90, 23, 0.2), square('D-2', 'district', 'DV-1', 90.2, 23, 0.2)] },
    'd/D-1.json': {
      v: GEO_FORMAT,
      places: [
        { ...square('U-1', 'upazila', 'D-1', 90, 23, 0.1), b: [90, 23, 90.1, 23.2], g: [encodeRing([[90, 23], [90.1, 23], [90.1, 23.2], [90, 23.2]])] },
        { ...square('U-2', 'upazila', 'D-1', 90.1, 23, 0.1), b: [90.1, 23, 90.2, 23.2], g: [encodeRing([[90.1, 23], [90.2, 23], [90.2, 23.2], [90.1, 23.2]])] },
        square('UN-1', 'union', 'U-1', 90, 23, 0.05),
        // A union of U-2 that spills a little over the line into U-1.
        square('UN-2', 'union', 'U-2', 90.098, 23, 0.05),
      ],
    },
    'd/D-2.json': { v: GEO_FORMAT, places: [{ ...square('U-3', 'upazila', 'D-2', 90.2, 23, 0.2) }] },
  };
}

function lookup(data = files()) {
  const asked: string[] = [];
  const near = new NearMeLookup(async (file) => {
    asked.push(file);
    if (!data[file]) throw new Error(`no ${file}`);
    return data[file];
  });
  return { near, asked };
}

describe('NearMeLookup', () => {
  it('finds the upazila and the union, reading only the district it is in', async () => {
    const { near, asked } = lookup();
    const result = await near.locate([90.02, 23.02]);
    expect(result).toMatchObject({ kind: 'found', place: { placeId: 'U-1', tier: 'upazila' }, district: { placeId: 'D-1' }, union: { placeId: 'UN-1' }, approximate: false });
    expect(asked).toEqual(['districts.json', 'd/D-1.json']);
  });

  it('prefers the union of the upazila found over one that spills across the line', async () => {
    const { near } = lookup();
    const result = await near.locate([90.099, 23.01]);
    expect(result).toMatchObject({ kind: 'found', place: { placeId: 'U-1' }, union: null });
  });

  it('reads the neighbouring district too near a border, and finds the right one', async () => {
    const { near, asked } = lookup();
    const result = await near.locate([90.205, 23.1]);
    expect(result).toMatchObject({ kind: 'found', place: { placeId: 'U-3' }, district: { placeId: 'D-2' } });
    expect(asked).toContain('d/D-1.json');
    expect(asked).toContain('d/D-2.json');
  });

  it('takes the nearest place within a short distance when no outline holds the point', async () => {
    const { near } = lookup();
    // 0.005° (about 550 m) south of the districts: a char or the river.
    const result = await near.locate([90.05, 22.995]);
    expect(result).toMatchObject({ kind: 'found', place: { placeId: 'U-1' }, approximate: true });
  });

  it('says outside for a point abroad, at sea or far from every place', async () => {
    const { near } = lookup();
    expect(await near.locate([-0.12, 51.5])).toEqual({ kind: 'outside' });
    expect(await near.locate([91.5, 21])).toEqual({ kind: 'outside' });
  });

  it('falls back to the district when no upazila outline is near', async () => {
    const data = files();
    data['d/D-2.json'] = { v: GEO_FORMAT, places: [] };
    const { near } = lookup(data);
    expect(await near.locate([90.35, 23.15])).toMatchObject({ kind: 'found', place: { placeId: 'D-2', tier: 'district' }, union: null, approximate: false });
  });

  it('hands the outline of a place it found, from the file already read', async () => {
    const { near, asked } = lookup();
    await near.locate([90.02, 23.02]);
    const shape = await near.placeShape('D-1', 'UN-1');
    expect(shape?.id).toBe('UN-1');
    expect(shape?.rings.length).toBeGreaterThan(0);
    expect(await near.placeShape('D-1', 'UN-404')).toBeNull();
    expect(await near.placeShape('D-9', 'UN-1')).toBeNull();
    expect(asked).toEqual(['districts.json', 'd/D-1.json']);
  });

  it('can be asked again after a failed download', async () => {
    let fail = true;
    const data = files();
    const near = new NearMeLookup(async (file) => {
      if (fail) throw new Error('offline');
      return data[file];
    });
    await expect(near.locate([90.02, 23.02])).rejects.toThrow('offline');
    fail = false;
    expect(await near.locate([90.02, 23.02])).toMatchObject({ kind: 'found', place: { placeId: 'U-1' } });
  });
});
