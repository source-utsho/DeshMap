// The capture session's reads of the live `pub` (read-only): the near tile and the Find it list.

import { describe, expect, it } from 'vitest';
import { sql } from '../db';
import { CAMERA_STAGES, FIND_IT_ORDER } from '../map/camera-tile';
import { getMapData } from '../map/server/data';
import { captureWork, findItWorks, nearTile } from './capture';
import { feedClock } from './sections';

describe('nearTile', () => {
  it('lists works with a pin or line in one zoom-12 tile, each site with its key and shape', async () => {
    // Savar (Dhaka): the tile of 90.2816 E, 23.7668 N
    const works = await nearTile(3075, 1769);
    expect(works.length).toBeGreaterThan(5);
    const pinned = works.find((w) => w.rid === 'C-410849');
    expect(pinned?.sites).toContainEqual({ key: 'typed:90281600:23766757', pin: [90.2816, 23.766757] });
    for (const w of works) {
      expect(w.sites.length).toBeGreaterThan(0);
      for (const s of w.sites) {
        expect(s.key).toMatch(/^[a-z][a-z0-9_]*:\S+$/);
        if ('line' in s) expect(s.line.length).toBeGreaterThan(0);
      }
    }
  });
  it('leaves out cancelled works, as the camera does', async () => {
    // A tile with two cancelled works that have an exact site (19 Dec 2026: 36 in the country).
    const [x, y] = [3062, 1780];
    const [had] = await sql<{ n: number }[]>`
      select count(distinct w.work_id)::int as n
        from pub.work_place wp join pub.work w on w.work_id = wp.work_id
       where w.stage = 'cancelled' and wp.precision <= 2
         and st_intersects(wp.geom, st_transform(st_tileenvelope(12, ${x}, ${y}), 4326))`;
    expect(had.n).toBeGreaterThan(0);
    const works = await nearTile(x, y);
    expect(works.length).toBeGreaterThan(0);
    expect(works.filter((w) => w.stage === 'cancelled')).toEqual([]);
  });
});

describe('findItWorks', () => {
  it('gives the chip’s works of a union: no pin or line, not purchases, any stage but cancelled', async () => {
    const [place] = await findItWorks(['UN-3369']);
    expect(place.place.placeId).toBe('UN-3369');
    expect(place.items.length).toBeGreaterThan(0);
    const ids = place.items.map((c) => c.workId);
    const rows = await sql<{ best_precision: number; site_kind: string | null }[]>`select best_precision, site_kind from pub.work where work_id = any(${ids}::bigint[])`;
    for (const r of rows) {
      expect(r.best_precision).toBeGreaterThan(2);
      expect(r.site_kind).not.toBe('purchase');
    }
    expect(place.total).toBeGreaterThanOrEqual(place.items.length);
    // Any stage but cancelled, the works now first; the same number as the chip's "Find it".
    for (const c of place.items) expect(FIND_IT_ORDER).toContain(c.stage);
    const order = place.items.map((c) => FIND_IT_ORDER.indexOf(c.stage));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const data = await getMapData();
    const findIt = await data.counts({ stages: [...CAMERA_STAGES] }, feedClock());
    const i = data.places.findIndex((p) => p.id === 'UN-3369');
    expect(place.total).toBe(findIt.n[i] - findIt.settled[i]);
  });
  it('ignores places that are not unions or pourashavas', async () => {
    expect(await findItWorks(['U-153'])).toEqual([]);
  });
});

describe('captureWork', () => {
  it('gives a pinned work its site, a work with no site none', async () => {
    expect((await captureWork('C-410849'))?.sites.map((s) => s.key)).toContain('typed:90281600:23766757');
    const unplaced = await captureWork('C-2721867');
    expect(unplaced?.sites).toEqual([]);
    expect(unplaced?.purchase).toBe(false);
  });
});
